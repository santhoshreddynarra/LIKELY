import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { resetEnvCacheForTests } from "../config/env";
import { disconnectPrisma, getPrismaClient } from "../config/prisma";
import { resetRateLimitStoresForTests } from "../middleware/rateLimit";
import { resetWorkerMonitorForTests } from "../modules/ingestion/workerMonitor";
import { extractApplicationQuestionsFromPortal } from "../modules/applications/questionExtractor";
import {
  captureServerException,
  resetErrorTrackerForTests
} from "../services/errorTracker";
import { S3PrivateObjectStorage } from "../services/objectStorage";

const runKey = `sec10-${Date.now()}`;
const studentEmail = `${runKey}-student@likely-test.invalid`;
let tmpStorageDir = "";

function buildMinimalPdfBuffer(textLines: string[]): Buffer {
  const streamData = textLines
    .map((line, idx) => {
      const safe = line
        .replace(/\\/g, "\\\\")
        .replace(/\(/g, "\\(")
        .replace(/\)/g, "\\)");
      return `BT /F1 11 Tf 40 ${760 - idx * 18} Td (${safe}) Tj ET`;
    })
    .join("\n");

  const objects = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >> endobj\n",
    "4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
    `5 0 obj << /Length ${Buffer.byteLength(streamData, "latin1")} >> stream\n${streamData}\nendstream endobj\n`
  ];

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, "latin1"));
    pdf += obj;
  }

  const xrefOffset = Buffer.byteLength(pdf, "latin1");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets.slice(1)) {
    pdf += `${String(off).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdf, "latin1");
}

const originalEnv = { ...process.env };

beforeAll(async () => {
  tmpStorageDir = await fs.mkdtemp(path.join(os.tmpdir(), "likely-sec10-"));
  process.env.NODE_ENV = "test";
  process.env.DATABASE_URL =
    process.env.DATABASE_URL ||
    "postgresql://likely:likely_dev_password@localhost:5432/likely_dev?schema=public";
  process.env.JWT_SECRET =
    process.env.JWT_SECRET || "test-only-jwt-signing-key-minimum-32-chars";
  process.env.INGESTION_API_KEY = "test-ingestion-token-phase10";
  process.env.STORAGE_PROVIDER = "local";
  process.env.STORAGE_LOCAL_ROOT = tmpStorageDir;
  process.env.CORS_ORIGINS = "http://localhost:5173,https://app.likely.in";
  resetEnvCacheForTests();
  resetRateLimitStoresForTests();
  resetWorkerMonitorForTests();
  resetErrorTrackerForTests();
});

afterAll(async () => {
  const prisma = getPrismaClient();
  await prisma.user.deleteMany({ where: { email: studentEmail } });
  await disconnectPrisma();
  await fs.rm(tmpStorageDir, { recursive: true, force: true });

  process.env = { ...originalEnv };
  resetEnvCacheForTests();
  resetRateLimitStoresForTests();
  resetWorkerMonitorForTests();
  resetErrorTrackerForTests();
});

describe("Phase 10 Security, Rate Limiting, S3 Storage, Monitoring & Privacy", () => {
  it("enforces strict CORS origin allowlist and security headers", async () => {
    const app = createApp({
      healthDeps: {
        checkDatabase: async () => ({ status: "up", latencyMs: 1 }),
        checkRedis: async () => ({ status: "up", latencyMs: 1 })
      }
    });

    const allowedRes = await request(app)
      .get("/api/health")
      .set("Origin", "https://app.likely.in");
    expect(allowedRes.status).toBe(200);
    expect(allowedRes.headers["access-control-allow-origin"]).toBe(
      "https://app.likely.in"
    );
    expect(allowedRes.headers["access-control-allow-credentials"]).toBe("true");
    expect(allowedRes.headers["x-content-type-options"]).toBe("nosniff");
    expect(allowedRes.headers["x-powered-by"]).toBeUndefined();
    expect(allowedRes.headers["referrer-policy"]).toBe("no-referrer");

    const blockedRes = await request(app)
      .get("/api/v1/jobs")
      .set("Origin", "https://phishing-clone.invalid");
    expect(blockedRes.status).toBe(403);
    expect(blockedRes.body.error.code).toBe("CORS_FORBIDDEN");
  });

  it("enforces API rate limiting with RateLimit/Retry-After headers while exempting /api/health", async () => {
    process.env.RATE_LIMIT_ENABLED = "true";
    process.env.RATE_LIMIT_WINDOW_MS = "60000";
    process.env.RATE_LIMIT_MAX_REQUESTS = "3";
    process.env.AUTH_RATE_LIMIT_MAX_REQUESTS = "2";
    resetEnvCacheForTests();
    resetRateLimitStoresForTests();

    const app = createApp({
      healthDeps: {
        checkDatabase: async () => ({ status: "up", latencyMs: 1 }),
        checkRedis: async () => ({ status: "up", latencyMs: 1 })
      }
    });

    try {
      const r1 = await request(app).get("/api/v1");
      const r2 = await request(app).get("/api/v1");
      const r3 = await request(app).get("/api/v1");
      const r4 = await request(app).get("/api/v1");

      expect(r1.status).toBe(200);
      expect(r2.status).toBe(200);
      expect(r3.status).toBe(200);
      expect(r4.status).toBe(429);
      expect(r4.body.error.code).toBe("RATE_LIMIT_EXCEEDED");
      expect(r4.headers["retry-after"]).toBeDefined();
      expect(r3.headers["ratelimit-remaining"]).toBe("0");

      // Infrastructure health probes remain unthrottled
      const healthRes = await request(app).get("/api/health");
      expect(healthRes.status).toBe(200);

      // Reset bucket + raise global limit so strict authRateLimiter (max 2) triggers specifically
      resetRateLimitStoresForTests();
      process.env.RATE_LIMIT_MAX_REQUESTS = "20";
      resetEnvCacheForTests();

      const auth1 = await request(app)
        .post("/api/v1/auth/login")
        .send({ email: "nobody@likely.invalid", password: "Password123" });
      const auth2 = await request(app)
        .post("/api/v1/auth/login")
        .send({ email: "nobody@likely.invalid", password: "Password123" });
      const auth3 = await request(app)
        .post("/api/v1/auth/login")
        .send({ email: "nobody@likely.invalid", password: "Password123" });

      expect(auth1.status).not.toBe(429);
      expect(auth2.status).not.toBe(429);
      expect(auth3.status).toBe(429);
    } finally {
      process.env.RATE_LIMIT_ENABLED = "false";
      resetEnvCacheForTests();
      resetRateLimitStoresForTests();
    }
  });

  it("sets HttpOnly + SameSite=None + Secure cookies when configured for cross-origin production deployment", async () => {
    process.env.COOKIE_SAME_SITE = "none";
    process.env.COOKIE_SECURE = "false"; // coerced true by SameSite=None invariant
    resetEnvCacheForTests();

    const app = createApp({
      healthDeps: {
        checkDatabase: async () => ({ status: "up", latencyMs: 1 }),
        checkRedis: async () => ({ status: "up", latencyMs: 1 })
      }
    });

    try {
      const rejectedConsent = await request(app)
        .post("/api/v1/auth/register")
        .send({
          fullName: "Privacy Check",
          email: studentEmail,
          password: "Password123",
          privacyConsentAccepted: false
        });
      expect(rejectedConsent.status).toBe(422);

      const res = await request(app)
        .post("/api/v1/auth/register")
        .send({
          fullName: "Privacy Check",
          email: studentEmail,
          password: "Password123",
          privacyConsentAccepted: true,
          aiProcessingConsent: true
        });
      expect(res.status).toBe(201);
      const setCookie = res.headers["set-cookie"]?.[0] ?? "";
      expect(setCookie).toContain("HttpOnly");
      expect(setCookie).toContain("SameSite=None");
      expect(setCookie).toContain("Secure");
    } finally {
      delete process.env.COOKIE_SAME_SITE;
      delete process.env.COOKIE_SECURE;
      resetEnvCacheForTests();
    }
  });

  it("verifies S3PrivateObjectStorage put/get/delete, private metadata, and traversal rejection", async () => {
    const objects = new Map<string, { body: Buffer; metadata?: Record<string, string> }>();
    const fakeS3Client = {
      send: async (cmd: { constructor: { name: string }; input: Record<string, any> }) => {
        const type = cmd.constructor.name;
        if (type === "PutObjectCommand") {
          objects.set(cmd.input.Key, {
            body: cmd.input.Body,
            metadata: cmd.input.Metadata
          });
          return {};
        }
        if (type === "GetObjectCommand") {
          const hit = objects.get(cmd.input.Key);
          if (!hit) {
            const err = new Error("Not found");
            err.name = "NoSuchKey";
            throw err;
          }
          return {
            Body: {
              transformToByteArray: async () => new Uint8Array(hit.body)
            }
          };
        }
        if (type === "DeleteObjectCommand") {
          objects.delete(cmd.input.Key);
          return {};
        }
        return {};
      }
    };

    const storage = new S3PrivateObjectStorage({
      bucket: "likely-private-resumes-test",
      region: "ap-south-1",
      client: fakeS3Client as never
    });

    await storage.putObject(
      "resumes/u1/cv.pdf",
      Buffer.from("PDF-CONTENT"),
      "application/pdf"
    );
    expect(objects.get("resumes/u1/cv.pdf")?.metadata?.visibility).toBe(
      "private"
    );

    const downloaded = await storage.getObject("resumes/u1/cv.pdf");
    expect(downloaded.toString()).toBe("PDF-CONTENT");

    await expect(storage.putObject("../escape.pdf", Buffer.from("x"), "application/pdf")).rejects.toMatchObject({
      code: "INVALID_STORAGE_KEY"
    });

    await storage.deleteObject("resumes/u1/cv.pdf");
    await expect(storage.getObject("resumes/u1/cv.pdf")).rejects.toMatchObject({
      code: "STORAGE_OBJECT_NOT_FOUND"
    });
  });

  it("blocks SSRF fetches against localhost/loopback inside portal question extraction", async () => {
    const result = await extractApplicationQuestionsFromPortal(
      {
        title: "SDE Intern",
        companyName: "InternalCorp",
        location: "Bengaluru",
        workMode: "HYBRID",
        applyUrl: "http://127.0.0.1:8080/internal-admin",
        skills: ["TypeScript"],
        eligibleGradYears: [2027]
      },
      { allowExternalFetch: true }
    );
    expect(result.portalSupportLevel).toBe("MANUAL_ASSISTED");
    expect(result.questions.length).toBeGreaterThan(0);
  });

  it("monitors ingestion worker heartbeats and error tracking metrics on /api/health", async () => {
    const app = createApp({
      healthDeps: {
        checkDatabase: async () => ({ status: "up", latencyMs: 1 }),
        checkRedis: async () => ({ status: "up", latencyMs: 1 })
      }
    });

    const unauthBeat = await request(app)
      .post("/api/v1/ingestion/heartbeat")
      .send({ workerId: "w1", status: "idle" });
    expect(unauthBeat.status).toBe(401);

    const authBeat = await request(app)
      .post("/api/v1/ingestion/heartbeat")
      .set("X-Ingestion-Token", "test-ingestion-token-phase10")
      .send({
        workerId: "render-worker-sgp1",
        status: "idle",
        sourcesChecked: 4,
        lastRunStatus: "COMPLETED",
        message: "Processed 4 active sources"
      });
    expect(authBeat.status).toBe(200);

    captureServerException(new Error("Simulated DB timeout"), {
      requestId: "req-sec-1",
      path: "/api/v1/jobs",
      method: "GET",
      statusCode: 500
    });

    const health = await request(app).get("/api/health");
    expect(health.status).toBe(200);
    expect(health.body.data.checks.ingestionWorker.status).toBe("up");
    expect(health.body.data.checks.ingestionWorker.message).toContain(
      "Processed 4 active sources"
    );
    expect(health.body.data.monitoring.recentErrorCount).toBeGreaterThanOrEqual(
      1
    );
  });

  it("supports privacy consent updates, full data export without passwordHash, and permanent account + resume deletion", async () => {
    const app = createApp({
      healthDeps: {
        checkDatabase: async () => ({ status: "up", latencyMs: 1 }),
        checkRedis: async () => ({ status: "up", latencyMs: 1 })
      }
    });

    const agent = request.agent(app);
    const loginRes = await agent.post("/api/v1/auth/login").send({
      email: studentEmail,
      password: "Password123"
    });
    expect(loginRes.status).toBe(200);

    // Upload a private resume first so deletion proves storage cleanup
    const pdfBuf = buildMinimalPdfBuffer([
      "Privacy Test Student",
      "B.Tech CSE 2027",
      "Skills: TypeScript, Node.js"
    ]);
    const uploadRes = await agent
      .post("/api/v1/resumes")
      .field("title", "Privacy Erasure CV")
      .attach("file", pdfBuf, {
        filename: "privacy-cv.pdf",
        contentType: "application/pdf"
      });
    expect(uploadRes.status).toBe(201);
    const resumeId = uploadRes.body.data.id as string;

    const prisma = getPrismaClient();
    const resumeRow = await prisma.resume.findUniqueOrThrow({
      where: { id: resumeId }
    });
    const storedFilePath = path.join(tmpStorageDir, resumeRow.storageKey);
    await expect(fs.access(storedFilePath)).resolves.toBeUndefined();

    // Toggle consent
    const consentRes = await agent.patch("/api/v1/auth/privacy").send({
      aiProcessingConsent: false
    });
    expect(consentRes.status).toBe(200);
    expect(consentRes.body.data.aiProcessingConsent).toBe(false);

    // Export user data & verify sensitive fields omitted
    const exportRes = await agent.get("/api/v1/auth/account/export");
    expect(exportRes.status).toBe(200);
    expect(exportRes.body.data.user.email).toBe(studentEmail);
    expect(exportRes.body.data.resumes).toHaveLength(1);
    expect(JSON.stringify(exportRes.body)).not.toContain("passwordHash");
    expect(JSON.stringify(exportRes.body)).not.toContain(resumeRow.storageKey);

    // Wrong password rejected before deletion
    const wrongDelete = await agent.delete("/api/v1/auth/account").send({
      confirmationText: "DELETE",
      password: "WrongPassword123"
    });
    expect(wrongDelete.status).toBe(401);

    // Valid deletion removes DB records + resume blob + clears cookie
    const deleteRes = await agent.delete("/api/v1/auth/account").send({
      confirmationText: "DELETE",
      password: "Password123"
    });
    expect(deleteRes.status).toBe(200);
    expect(deleteRes.body.data.deleted).toBe(true);
    expect(deleteRes.body.data.deletedResumeObjects).toBe(1);

    await expect(fs.access(storedFilePath)).rejects.toThrow();

    const afterMe = await agent.get("/api/v1/auth/me");
    expect(afterMe.status).toBe(401);
  });
});

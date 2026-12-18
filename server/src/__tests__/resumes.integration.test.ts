import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { resetEnvCacheForTests } from "../config/env";
import { disconnectPrisma, getPrismaClient } from "../config/prisma";

const runKey = `res-${Date.now()}`;
const ownerEmail = `${runKey}-owner@likely-test.invalid`;
const otherEmail = `${runKey}-other@likely-test.invalid`;
let storageTmpDir = "";

function buildMinimalPdfBuffer(textLines: string[]): Buffer {
  const streamData =
    textLines.length > 0
      ? textLines
          .map((line, idx) => {
            const safe = line
              .replace(/\\/g, "\\\\")
              .replace(/\(/g, "\\(")
              .replace(/\)/g, "\\)");
            return `BT /F1 11 Tf 40 ${760 - idx * 18} Td (${safe}) Tj ET`;
          })
          .join("\n")
      : "q 200 0 0 200 50 500 cm Q";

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

beforeAll(async () => {
  storageTmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "likely-resumes-test-"));
  process.env.NODE_ENV = "test";
  process.env.DATABASE_URL =
    process.env.DATABASE_URL ||
    "postgresql://likely:likely_dev_password@localhost:5432/likely_dev?schema=public";
  process.env.JWT_SECRET =
    process.env.JWT_SECRET ||
    "test-only-jwt-signing-key-minimum-32-chars";
  process.env.STORAGE_PROVIDER = "local";
  process.env.STORAGE_LOCAL_ROOT = storageTmpDir;
  process.env.RESUME_MAX_SIZE_MB = "1";
  resetEnvCacheForTests();
});

afterAll(async () => {
  const prisma = getPrismaClient();
  await prisma.user.deleteMany({
    where: { email: { in: [ownerEmail, otherEmail] } }
  });
  await disconnectPrisma();
  await fs.rm(storageTmpDir, { recursive: true, force: true });
});

describe("Phase 5 Resume Intelligence API integration", () => {
  const app = createApp({
    healthDeps: {
      checkDatabase: async () => ({ status: "up", latencyMs: 1 }),
      checkRedis: async () => ({ status: "not_configured" })
    }
  });

  it("rejects unauthenticated resume access", async () => {
    const res = await request(app).get("/api/v1/resumes");
    expect(res.status).toBe(401);
  });

  it("validates unsupported, oversized, malformed, and scanned PDFs, and enforces ownership & deletion", async () => {
    const ownerAgent = request.agent(app);
    await ownerAgent.post("/api/v1/auth/register").send({
      fullName: "Neha Sharma",
      email: ownerEmail,
      password: "Password123"
    });

    const otherAgent = request.agent(app);
    await otherAgent.post("/api/v1/auth/register").send({
      fullName: "Other Student",
      email: otherEmail,
      password: "Password123"
    });

    // 1. Unsupported format (.txt)
    const txtRes = await ownerAgent
      .post("/api/v1/resumes")
      .attach("file", Buffer.from("plain text resume"), {
        filename: "resume.txt",
        contentType: "text/plain"
      });
    expect(txtRes.status).toBe(415);
    expect(txtRes.body.error.code).toBe("UNSUPPORTED_FILE_TYPE");

    // 2. Oversized upload (> 1MB in test env)
    const hugeBuffer = Buffer.concat([
      Buffer.from("%PDF-1.4\n"),
      Buffer.alloc(1024 * 1024 + 512, "A")
    ]);
    const bigRes = await ownerAgent
      .post("/api/v1/resumes")
      .attach("file", hugeBuffer, {
        filename: "huge.pdf",
        contentType: "application/pdf"
      });
    expect(bigRes.status).toBe(413);
    expect(bigRes.body.error.code).toBe("FILE_TOO_LARGE");

    // 3. Malformed PDF rejected cleanly
    const malformedRes = await ownerAgent
      .post("/api/v1/resumes")
      .attach("file", Buffer.from("%PDF-1.4\nbroken-data"), {
        filename: "broken.pdf",
        contentType: "application/pdf"
      });
    expect(malformedRes.status).toBe(422);
    expect(malformedRes.body.error.code).toBe("MALFORMED_RESUME_FILE");

    // 4. Scanned PDF stored with SCANNED_PDF warning and zero invented skills
    const scannedPdfBuffer = buildMinimalPdfBuffer([]);
    const scannedRes = await ownerAgent
      .post("/api/v1/resumes")
      .field("title", "Scanned Scan Copy")
      .attach("file", scannedPdfBuffer, {
        filename: "scanned.pdf",
        contentType: "application/pdf"
      });
    expect(scannedRes.status).toBe(201);
    expect(scannedRes.body.data.parseStatus).toBe("SCANNED_PDF");
    expect(scannedRes.body.data.parsedSkills).toEqual([]);
    expect(scannedRes.body.data.isPrimary).toBe(true);

    // 5. Valid representative PDF upload becomes Version 2 (set primary)
    const validPdfBuffer = buildMinimalPdfBuffer([
      "Neha Sharma",
      "neha@iitb.ac.in",
      "Education",
      "IIT Bombay",
      "B.Tech in CSE 2023 - 2027 | CGPA: 8.9",
      "Technical Skills",
      "Python, TypeScript, React, PostgreSQL, Docker",
      "Experience",
      "Backend Intern | Razorflow | May 2026 - Jul 2026",
      "- Built APIs in TypeScript and PostgreSQL",
      "Projects",
      "Campus Matcher | Python, FastAPI",
      "- Built skill matcher"
    ]);
    const validRes = await ownerAgent
      .post("/api/v1/resumes")
      .field("title", "Backend Resume v2")
      .field("isPrimary", "true")
      .attach("file", validPdfBuffer, {
        filename: "neha_backend.pdf",
        contentType: "application/pdf"
      });

    expect(validRes.status).toBe(201);
    const resumeId = validRes.body.data.id as string;
    expect(validRes.body.data.parseStatus).toBe("COMPLETED");
    expect(validRes.body.data.isPrimary).toBe(true);
    expect(validRes.body.data.parsedData.name).toBe("Neha Sharma");
    expect(validRes.body.data.parsedData.graduationYear).toBe(2027);
    expect(validRes.body.data.parsedSkills).toEqual(
      expect.arrayContaining(["Python", "TypeScript", "React", "PostgreSQL"])
    );

    // 6. Multiple versions visible on GET /resumes
    const listRes = await ownerAgent.get("/api/v1/resumes");
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(2);
    expect(listRes.body.data[0].id).toBe(resumeId); // primary first

    // 7. Secure access: another user is blocked with 403
    const otherGet = await otherAgent.get(`/api/v1/resumes/${resumeId}`);
    expect(otherGet.status).toBe(403);
    const otherDownload = await otherAgent.get(
      `/api/v1/resumes/${resumeId}/download`
    );
    expect(otherDownload.status).toBe(403);
    const otherDelete = await otherAgent.delete(`/api/v1/resumes/${resumeId}`);
    expect(otherDelete.status).toBe(403);

    // 8. Owner can download private stored object
    const downloadRes = await ownerAgent.get(
      `/api/v1/resumes/${resumeId}/download`
    );
    expect(downloadRes.status).toBe(200);
    expect(downloadRes.headers["x-content-type-options"]).toBe("nosniff");
    expect(downloadRes.headers["cache-control"]).toBe("private, no-store");
    expect(Buffer.compare(downloadRes.body as Buffer, validPdfBuffer)).toBe(0);

    // 9. Owner can review/edit extracted data and sync to StudentProfile
    const editedData = {
      ...validRes.body.data.parsedData,
      skills: ["Python", "TypeScript", "React", "PostgreSQL", "Docker", "Redis"]
    };
    const editRes = await ownerAgent
      .patch(`/api/v1/resumes/${resumeId}`)
      .send({
        title: "Backend Resume v2 Reviewed",
        reviewedData: editedData,
        syncToProfile: true
      });
    expect(editRes.status).toBe(200);
    expect(editRes.body.data.isReviewed).toBe(true);
    expect(editRes.body.data.reviewedData.skills).toContain("Redis");

    const profileRes = await ownerAgent.get("/api/v1/profile");
    expect(profileRes.body.data.profile.skills).toContain("Redis");
    expect(profileRes.body.data.profile.graduationYear).toBe(2027);

    // 10. Deleting primary resume deletes DB record + stored file and promotes remaining resume
    const prisma = getPrismaClient();
    const dbRowBeforeDelete = await prisma.resume.findUnique({
      where: { id: resumeId }
    });
    const storedFilePath = path.join(
      storageTmpDir,
      dbRowBeforeDelete!.storageKey
    );
    await expect(fs.stat(storedFilePath)).resolves.toBeDefined();

    const delRes = await ownerAgent.delete(`/api/v1/resumes/${resumeId}`);
    expect(delRes.status).toBe(200);
    expect(delRes.body.data.deleted).toBe(true);
    await expect(fs.stat(storedFilePath)).rejects.toThrow();

    const remainingRes = await ownerAgent.get("/api/v1/resumes");
    expect(remainingRes.body.data).toHaveLength(1);
    expect(remainingRes.body.data[0].isPrimary).toBe(true);
  });
});

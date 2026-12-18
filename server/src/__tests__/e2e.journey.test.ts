import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { io as createSocketClient, type Socket } from "socket.io-client";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { resetEnvCacheForTests } from "../config/env";
import { disconnectPrisma, getPrismaClient } from "../config/prisma";
import { disconnectRedis } from "../config/redis";
import {
  closeNotificationWorker,
  setAutoAlertDispatchForTests,
  startNotificationWorker
} from "../modules/alerts/alerts.queue";
import { closeAllQueues } from "../services/queue";
import { closeSocketServer, initializeSocketServer } from "../services/socket";

const runKey = `e2e10-${Date.now()}`;
const studentEmail = `${runKey}-student@likely-test.invalid`;
const sourceSlug = `${runKey}-betaco-greenhouse`;
const companySlug = `${runKey}-betaco`;
const externalJobId = `${runKey}-gh-9001`;
const jobTitle = `${runKey} Backend Engineering Intern`;

let tmpDir = "";
let registryFilePath = "";
let atsServer: http.Server | null = null;
let atsBaseUrl = "";
let apiServer: http.Server | null = null;
let apiPort = 0;

function buildResumePdfBuffer(lines: string[]): Buffer {
  const streamData = lines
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

async function runPythonIngestionWorkerOnce(envVars: Record<string, string>): Promise<{
  code: number | null;
  stdout: string;
  stderr: string;
}> {
  const repoRoot = path.resolve(process.cwd(), "..");
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.env.PYTHON_EXECUTABLE || "python",
      ["-m", "ingestion.worker", "--once", "--source", sourceSlug],
      {
        cwd: repoRoot,
        env: { ...process.env, ...envVars }
      }
    );

    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => {
      stdout += d.toString();
    });
    child.stderr.on("data", (d) => {
      stderr += d.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => {
      resolve({ code, stdout, stderr });
    });
  });
}

beforeAll(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "likely-e2e10-"));
  const resumeDir = path.join(tmpDir, "resumes");
  await fs.mkdir(resumeDir, { recursive: true });

  process.env.NODE_ENV = "test";
  process.env.DATABASE_URL =
    process.env.DATABASE_URL ||
    "postgresql://likely:likely_dev_password@localhost:5432/likely_dev?schema=public";
  process.env.REDIS_URL = process.env.REDIS_URL || "redis://localhost:6379";
  process.env.JWT_SECRET =
    process.env.JWT_SECRET || "test-only-jwt-signing-key-minimum-32-chars";
  process.env.INGESTION_API_KEY = "e2e-ingestion-token-phase10";
  process.env.STORAGE_PROVIDER = "local";
  process.env.STORAGE_LOCAL_ROOT = resumeDir;
  process.env.ALERTS_ENABLED = "true";
  resetEnvCacheForTests();

  // 1. Simulated company Greenhouse career board HTTP server
  atsServer = http.createServer((req, res) => {
    const reqUrl = req.url || "/";
    if (reqUrl === "/robots.txt") {
      res.writeHead(200, { "Content-Type": "text/plain" });
      res.end("User-agent: *\nAllow: /\n");
      return;
    }

    if (reqUrl.startsWith(`/v1/boards/${companySlug}/jobs`)) {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          jobs: [
            {
              id: externalJobId,
              title: jobTitle,
              company_name: "BetaCo Systems India",
              location: { name: "Bengaluru, Karnataka (Hybrid)" },
              absolute_url: `https://boards.greenhouse.io/${companySlug}/jobs/${externalJobId}`,
              employment: "Internship",
              first_published: new Date().toISOString(),
              content:
                "<p>Join our core backend internship in Bengaluru for 2027 batch B.Tech CSE/IT students. Min CGPA 7.0. Stipend Rs 55,000 per month. Skills: TypeScript, Node.js, PostgreSQL.</p>"
            }
          ]
        })
      );
      return;
    }

    res.writeHead(404);
    res.end("Not found");
  });

  await new Promise<void>((resolve) => {
    atsServer!.listen(0, "127.0.0.1", () => resolve());
  });
  const atsAddr = atsServer.address();
  const atsPort = typeof atsAddr === "object" && atsAddr ? atsAddr.port : 0;
  atsBaseUrl = `http://127.0.0.1:${atsPort}`;

  registryFilePath = path.join(tmpDir, "sources.json");
  await fs.writeFile(
    registryFilePath,
    JSON.stringify({
      sources: [
        {
          name: "BetaCo Greenhouse",
          slug: sourceSlug,
          source_type: "ATS_FEED",
          adapter_type: "greenhouse",
          base_url: `${atsBaseUrl}/v1/boards/${companySlug}/jobs`,
          company_name: "BetaCo Systems India",
          company_slug: companySlug,
          company_website_url: atsBaseUrl,
          is_active: true,
          rate_limit_ms: 0,
          respect_robots_txt: true,
          india_only: true,
          early_career_only: true,
          config: {}
        }
      ]
    })
  );

  // 2. Real Express + Socket.IO + BullMQ worker API server
  setAutoAlertDispatchForTests(true);
  const app = createApp();
  apiServer = http.createServer(app);
  initializeSocketServer(apiServer);
  startNotificationWorker();

  await new Promise<void>((resolve) => {
    apiServer!.listen(0, "127.0.0.1", () => resolve());
  });
  const apiAddr = apiServer.address();
  apiPort = typeof apiAddr === "object" && apiAddr ? apiAddr.port : 0;
});

afterAll(async () => {
  setAutoAlertDispatchForTests(null);
  await closeNotificationWorker();
  await closeSocketServer();
  await closeAllQueues();

  if (apiServer) {
    await new Promise<void>((resolve) => apiServer!.close(() => resolve()));
  }
  if (atsServer) {
    await new Promise<void>((resolve) => atsServer!.close(() => resolve()));
  }

  const prisma = getPrismaClient();
  await prisma.user.deleteMany({ where: { email: studentEmail } });
  await prisma.job.deleteMany({ where: { externalId: externalJobId } });
  await prisma.jobSource.deleteMany({ where: { slug: sourceSlug } });
  await prisma.company.deleteMany({ where: { slug: companySlug } });
  await disconnectRedis();
  await disconnectPrisma();

  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe("Phase 10 Full End-to-End Beta User Journey", () => {
  it("completes publish -> Python discovery & normalization -> storage -> student view -> match -> Socket.IO alert -> review -> application assist -> external submit -> tracker updates", async () => {
    const baseApiUrl = `http://127.0.0.1:${apiPort}`;
    const studentAgent = request.agent(baseApiUrl);

    // Step 1: Student registers (accepting privacy policy & AI consent), completes onboarding, uploads PDF resume
    const regRes = await studentAgent.post("/api/v1/auth/register").send({
      fullName: "Riya Verma",
      email: studentEmail,
      password: "Password123",
      privacyConsentAccepted: true,
      aiProcessingConsent: true
    });
    expect(regRes.status).toBe(201);
    const setCookieHeader = regRes.headers["set-cookie"]?.[0] ?? "";
    const sessionCookie = setCookieHeader.split(";")[0] ?? "";
    expect(sessionCookie).toContain("likely_session=");

    const onboardingRes = await studentAgent.patch("/api/v1/profile").send({
      collegeName: "NIT Warangal",
      degree: "B.Tech",
      branch: "CSE",
      graduationYear: 2027,
      cgpa: 8.6,
      activeBacklogs: 0,
      city: "Bengaluru",
      state: "Karnataka",
      skills: ["TypeScript", "Node.js", "PostgreSQL"],
      preferredRoles: ["Backend Engineer", "Software Intern"],
      preferredTypes: ["INTERNSHIP"],
      preferredWorkModes: ["HYBRID", "REMOTE"],
      preferredLocations: ["Bengaluru"],
      realtimeAlertsEnabled: true,
      emailAlertsEnabled: false,
      minMatchScore: 55,
      alertGradYears: [2027],
      onboardingCompleted: true
    });
    expect(onboardingRes.status).toBe(200);

    const resumePdf = buildResumePdfBuffer([
      "Riya Verma",
      "B.Tech CSE NIT Warangal Class of 2027 CGPA 8.6",
      "Technical Skills: TypeScript, Node.js, PostgreSQL, Express",
      "Projects: Built high-throughput TypeScript and PostgreSQL job alert API."
    ]);
    const uploadRes = await studentAgent
      .post("/api/v1/resumes")
      .field("title", "Riya Backend Resume")
      .field("isPrimary", "true")
      .attach("file", resumePdf, {
        filename: "riya-backend.pdf",
        contentType: "application/pdf"
      });
    expect(uploadRes.status).toBe(201);
    const uploadedResumeId = uploadRes.body.data.id as string;

    // Step 2: Connect authenticated Socket.IO client awaiting real-time match alert
    let socket: Socket | null = null;
    const realtimeAlertPromise = new Promise<{
      title: string;
      matchScore: number | null;
      metadata: Record<string, any> | null;
    }>((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error("Timed out waiting for real-time Socket.IO notification:new"));
      }, 15000);

      socket = createSocketClient(baseApiUrl, {
        extraHeaders: { Cookie: sessionCookie },
        transports: ["websocket", "polling"]
      });

      socket.on("notification:new", (payload) => {
        if (payload?.title?.includes(runKey) || payload?.body?.includes(runKey)) {
          clearTimeout(timeout);
          resolve(payload);
        }
      });
      socket.on("connect_error", (err) => {
        clearTimeout(timeout);
        reject(err);
      });
    });

    try {
      // Wait briefly until socket connects & joins private room
      await new Promise((r) => setTimeout(r, 400));

      // Step 3: Execute real Python ingestion worker against company's live HTTP board -> posts to Node API
      const pyResult = await runPythonIngestionWorkerOnce({
        LIKELY_API_URL: `${baseApiUrl}/api`,
        INGESTION_API_KEY: "e2e-ingestion-token-phase10",
        LIKELY_SOURCES_REGISTRY: registryFilePath
      });
      expect(pyResult.code).toBe(0);

      // Step 4: Wait for real-time Socket.IO alert delivered via Redis + BullMQ
      const pushedAlert = await realtimeAlertPromise;
      expect(pushedAlert.matchScore).toBeGreaterThanOrEqual(55);
    } finally {
      if (socket) {
        (socket as Socket).disconnect();
      }
    }

    // Verify stored unread notification history
    const notifRes = await studentAgent.get("/api/v1/alerts/notifications?unreadOnly=true");
    expect(notifRes.status).toBe(200);
    expect(
      notifRes.body.data.notifications.some((n: { title: string; body: string }) =>
        n.body.includes(jobTitle) || n.title.includes(jobTitle)
      )
    ).toBe(true);

    // Step 5: Student discovers the job in /api/v1/jobs and reviews normalized detail & eligibility match
    const searchRes = await studentAgent.get(
      `/api/v1/jobs?search=${encodeURIComponent(runKey)}&sort=relevance`
    );
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data).toHaveLength(1);
    const discoveredJob = searchRes.body.data[0];
    expect(discoveredJob.title).toBe(jobTitle);
    expect(discoveredJob.eligibleGradYears).toContain(2027);

    const detailRes = await studentAgent.get(`/api/v1/jobs/${discoveredJob.slug}`);
    expect(detailRes.status).toBe(200);

    const matchRes = await studentAgent.get(
      `/api/v1/matches/jobs/${discoveredJob.slug}`
    );
    expect(matchRes.status).toBe(200);
    expect(matchRes.body.data.match.eligibilityStatus).toBe("ELIGIBLE");
    expect(matchRes.body.data.match.overallScore).toBeGreaterThanOrEqual(65);
    expect(matchRes.body.data.match.matchedSkills.length).toBeGreaterThanOrEqual(2);

    // Step 6: Student initiates Assisted Application (selects resume & drafts answers)
    const prepareRes = await studentAgent
      .post("/api/v1/applications/prepare")
      .send({
        jobId: discoveredJob.id,
        allowExternalFetch: false
      });
    expect(prepareRes.status).toBe(200);
    const application = prepareRes.body.data;
    expect(application.recommendedResumeId).toBe(uploadedResumeId);
    expect(application.status).toBe("INTERESTED");
    expect(application.questions.length).toBeGreaterThan(0);
    expect(application.allAnswersApproved).toBe(false);

    // Guard check: Cannot mark APPLIED without manual confirmation when answers are unapproved
    const blockedApply = await studentAgent
      .patch(`/api/v1/applications/${application.id}`)
      .send({ status: "APPLIED" });
    expect(blockedApply.status).toBe(400);
    expect(blockedApply.body.error.code).toBe("MANUAL_CONFIRMATION_REQUIRED");

    // Student reviews, edits first answer, and approves all drafts
    const firstQuestion = application.questions[0];
    const editApproveRes = await studentAgent
      .patch(`/api/v1/applications/${application.id}/answers`)
      .send({
        answers: [
          {
            questionId: firstQuestion.id,
            answer:
              "B.Tech CSE (2027) at NIT Warangal experienced in TypeScript, Node.js, and PostgreSQL backend services.",
            approved: true
          }
        ],
        approveAll: true
      });
    expect(editApproveRes.status).toBe(200);
    expect(editApproveRes.body.data.allAnswersApproved).toBe(true);

    // Step 7: Student opens external official link & confirms manual submission -> tracker updates to APPLIED
    const openRes = await studentAgent
      .patch(`/api/v1/applications/${application.id}`)
      .send({ recordPortalOpen: true });
    expect(openRes.status).toBe(200);
    expect(openRes.body.data.portalOpenedAt).not.toBeNull();

    const appliedRes = await studentAgent
      .patch(`/api/v1/applications/${application.id}`)
      .send({
        status: "APPLIED",
        confirmManualSubmission: true,
        statusNote: "Submitted manually on official BetaCo Greenhouse board."
      });
    expect(appliedRes.status).toBe(200);
    expect(appliedRes.body.data.status).toBe("APPLIED");
    expect(appliedRes.body.data.appliedAt).not.toBeNull();

    // Advance tracker further through assessment & interview
    const oaRes = await studentAgent
      .patch(`/api/v1/applications/${application.id}`)
      .send({
        status: "ONLINE_ASSESSMENT",
        statusNote: "HackerRank OA invite received"
      });
    expect(oaRes.status).toBe(200);
    expect(oaRes.body.data.status).toBe("ONLINE_ASSESSMENT");

    const interviewRes = await studentAgent
      .patch(`/api/v1/applications/${application.id}`)
      .send({
        status: "INTERVIEW",
        statusNote: "Cleared OA, technical round scheduled"
      });
    expect(interviewRes.status).toBe(200);
    expect(interviewRes.body.data.status).toBe("INTERVIEW");
    expect(interviewRes.body.data.history.length).toBeGreaterThanOrEqual(4);
  }, 45000);
});

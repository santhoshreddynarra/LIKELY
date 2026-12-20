import http from "node:http";
import type { AddressInfo } from "node:net";
import { io as socketClient } from "socket.io-client";
import request from "supertest";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from "vitest";
import { createApp } from "../app";
import { resetEnvCacheForTests } from "../config/env";
import { disconnectPrisma, getPrismaClient } from "../config/prisma";
import { disconnectRedis } from "../config/redis";
import {
  enqueueChannelDeliveryJob,
  setAutoAlertDispatchForTests,
  startNotificationWorker,
  closeNotificationWorker
} from "../modules/alerts/alerts.queue";
import {
  runNewJobAlertPipeline,
  step1ValidateJobForAlerts
} from "../modules/alerts/alerts.pipeline";
import {
  PermanentDeliveryError,
  setAlertTransportsForTests,
  TransientDeliveryError
} from "../modules/alerts/alerts.transports";
import { closeAllQueues } from "../services/queue";
import { closeSocketServer, initializeSocketServer } from "../services/socket";

const TEST_INGEST_TOKEN = "test-only-alerts-ingestion-token-1234";
const runKey = `alert-${Date.now()}`;
const sourceSlug = `${runKey}-source`;
const companySlug = `${runKey}-company`;
const eligibleEmail = `${runKey}-elig@likely-test.invalid`;
const ineligibleEmail = `${runKey}-inelig@likely-test.invalid`;

const mockSendEmail = vi.fn();
const mockSendTelegram = vi.fn();

async function waitForCondition(
  predicate: () => Promise<boolean>,
  timeoutMs = 8000,
  intervalMs = 80
): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await predicate()) return;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error(`Condition did not become true within ${timeoutMs}ms`);
}

let httpServer: http.Server | null = null;
let socketPort = 0;

beforeAll(async () => {
  process.env.NODE_ENV = "test";
  process.env.DATABASE_URL =
    process.env.DATABASE_URL ||
    "postgresql://likely:likely_dev_password@localhost:5432/likely_dev?schema=public";
  process.env.REDIS_URL = process.env.REDIS_URL || "redis://localhost:6379";
  process.env.JWT_SECRET =
    process.env.JWT_SECRET || "test-only-jwt-signing-key-minimum-32-chars";
  process.env.INGESTION_API_KEY = TEST_INGEST_TOKEN;
  process.env.ALERTS_ENABLED = "true";
  resetEnvCacheForTests();

  const prisma = getPrismaClient();
  await prisma.jobSource.create({
    data: {
      name: "Alerts Test Source",
      slug: sourceSlug,
      sourceType: "MANUAL",
      adapterType: "manual",
      baseUrl: "https://example.invalid/alerts-source"
    }
  });

  startNotificationWorker();
});

beforeEach(() => {
  mockSendEmail.mockReset().mockResolvedValue({ messageId: "mock-email-id" });
  mockSendTelegram.mockReset().mockResolvedValue({ messageId: "mock-tg-id" });
  setAlertTransportsForTests({
    sendEmail: mockSendEmail,
    sendTelegram: mockSendTelegram
  });
  setAutoAlertDispatchForTests(true);
});

afterAll(async () => {
  setAutoAlertDispatchForTests(null);
  setAlertTransportsForTests(null);
  await closeNotificationWorker();
  await closeAllQueues();
  await closeSocketServer();
  if (httpServer) {
    await new Promise<void>((resolve) => httpServer?.close(() => resolve()));
  }

  const prisma = getPrismaClient();
  await prisma.user.deleteMany({
    where: { email: { in: [eligibleEmail, ineligibleEmail] } }
  });
  await prisma.job.deleteMany({
    where: { source: { slug: sourceSlug } }
  });
  await prisma.jobSource.deleteMany({ where: { slug: sourceSlug } });
  await prisma.company.deleteMany({ where: { slug: companySlug } });
  await disconnectRedis();
  await disconnectPrisma();
});

describe("Phase 7 Real-Time Opportunity Alerts, BullMQ, Preferences & Anti-Spam", () => {
  const app = createApp({
    healthDeps: {
      checkDatabase: async () => ({ status: "up", latencyMs: 1 }),
      checkRedis: async () => ({ status: "up", latencyMs: 1 })
    }
  });

  it("enforces explicit Telegram opt-in validation, Socket.IO delivery, BullMQ workers, deduplication, and daily rate limits", async () => {
    httpServer = http.createServer(app);
    initializeSocketServer(httpServer);
    await new Promise<void>((resolve) => {
      httpServer!.listen(0, () => {
        socketPort = (httpServer!.address() as AddressInfo).port;
        resolve();
      });
    });

    const eligAgent = request.agent(app);
    const regElig = await eligAgent.post("/api/v1/auth/register").send({
      fullName: "Asha Iyer",
      email: eligibleEmail,
      password: "Password123"
    });
    const setCookieHeader = regElig.headers["set-cookie"]?.[0] ?? "";

    await eligAgent.patch("/api/v1/profile").send({
      collegeName: "NIT Surathkal",
      degree: "B.Tech",
      branch: "CSE",
      graduationYear: 2029,
      cgpa: 8.5,
      activeBacklogs: 0,
      city: "Bengaluru",
      skills: ["TypeScript", "Node.js", "PostgreSQL"],
      preferredRoles: ["Backend Engineer"],
      preferredTypes: ["INTERNSHIP"],
      preferredWorkModes: ["HYBRID", "REMOTE"],
      preferredLocations: ["Bengaluru"],
      onboardingCompleted: true
    });

    // Telegram opt-in MUST fail if telegramChatId is omitted
    const badTgPref = await eligAgent.patch("/api/v1/alerts/preferences").send({
      telegramAlertsEnabled: true
    });
    expect(badTgPref.status).toBe(400);

    // Enable explicit Telegram opt-in + grad-year + threshold + daily rate cap = 2
    const goodPref = await eligAgent.patch("/api/v1/alerts/preferences").send({
      realtimeAlertsEnabled: true,
      emailAlertsEnabled: true,
      digestFrequency: "INSTANT",
      minMatchScore: 60,
      alertGradYears: [2029],
      telegramAlertsEnabled: true,
      telegramChatId: "998877665",
      maxAlertsPerDay: 2
    });
    expect(goodPref.status).toBe(200);
    expect(goodPref.body.data.telegramAlertsEnabled).toBe(true);
    expect(goodPref.body.data.telegramOptedInAt).not.toBeNull();

    // Second student: 2025 batch, no Telegram opt-in -> must NEVER receive 2027 alert
    const ineligAgent = request.agent(app);
    await ineligAgent.post("/api/v1/auth/register").send({
      fullName: "Rohan 2025",
      email: ineligibleEmail,
      password: "Password123"
    });
    await ineligAgent.patch("/api/v1/profile").send({
      collegeName: "ABC College",
      degree: "B.Tech",
      branch: "CSE",
      graduationYear: 2025,
      cgpa: 8.0,
      skills: ["TypeScript", "Node.js", "PostgreSQL"],
      onboardingCompleted: true
    });
    await ineligAgent.patch("/api/v1/alerts/preferences").send({
      minMatchScore: 50,
      telegramAlertsEnabled: false
    });

    // Connect authenticated Socket.IO client for eligible student
    const receivedSocketEvents: Array<{ id: string; title: string }> = [];
    const clientSocket = socketClient(`http://localhost:${socketPort}`, {
      extraHeaders: { Cookie: setCookieHeader },
      transports: ["websocket"]
    });

    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("Socket connect timeout")),
        5000
      );
      clientSocket.on("system:welcome", (payload: { authenticated?: boolean }) => {
        if (payload.authenticated) {
          clearTimeout(timer);
          resolve();
        }
      });
      clientSocket.on("connect_error", reject);
    });

    clientSocket.on("notification:new", (payload: { id: string; title: string }) => {
      receivedSocketEvents.push(payload);
    });

    // Create a Saved Search matching PostgreSQL + TypeScript for 2027
    const savedSearchRes = await eligAgent
      .post("/api/v1/alerts/saved-searches")
      .send({
        name: "2029 Backend Interns",
        queryFilters: {
          opportunityType: "INTERNSHIP",
          gradYear: 2029,
          skills: "TypeScript"
        },
        alertsEnabled: true,
        gradYears: [2029],
        minMatchScore: 60
      });
    expect(savedSearchRes.status).toBe(201);

    // 1. Ingest Job #1 (eligible 2027) + Expired Job #0 (deadline passed -> skipped in Step 1)
    const ingest1 = await request(app)
      .post("/api/v1/ingestion/ingest")
      .set("X-Ingestion-Token", TEST_INGEST_TOKEN)
      .send({
        sourceSlug,
        status: "COMPLETED",
        isFullSnapshot: false,
        items: [
          {
            externalId: `${runKey}-expired`,
            slug: `${runKey}-expired-job`,
            title: "Expired TypeScript Intern",
            companyName: "AlertPay India",
            companySlug,
            canonicalUrl: `https://careers.razorpay.com/jobs/${runKey}/expired`,
            applyUrl: `https://careers.razorpay.com/apply/${runKey}/expired`,
            opportunityType: "INTERNSHIP",
            workMode: "HYBRID",
            location: "Bengaluru, Karnataka",
            eligibleBranches: ["CSE"],
            eligibleDegrees: ["B.Tech"],
            eligibleGradYears: [2029],
            skills: ["TypeScript", "Node.js"],
            description: "Backend API intern.",
            deadlineAt: "2025-01-01T00:00:00.000Z"
          },
          {
            externalId: `${runKey}-job-1`,
            slug: `${runKey}-backend-1`,
            title: "Backend Node.js Intern #1",
            companyName: "AlertPay India",
            companySlug,
            canonicalUrl: `https://careers.razorpay.com/jobs/${runKey}/job-1`,
            applyUrl: `https://careers.razorpay.com/apply/${runKey}/job-1`,
            opportunityType: "INTERNSHIP",
            workMode: "HYBRID",
            location: "Bengaluru, Karnataka",
            minCgpa: 7.5,
            maxActiveBacklogs: 0,
            eligibleBranches: ["CSE", "IT"],
            eligibleDegrees: ["B.Tech"],
            eligibleGradYears: [2029],
            skills: ["TypeScript", "Node.js", "PostgreSQL"],
            description: "Build Node.js REST APIs with TypeScript and PostgreSQL."
          }
        ]
      });
    expect(ingest1.status).toBe(200);

    // Wait for BullMQ worker + Redis to complete all 3 deliveries & Socket.IO emit
    await waitForCondition(async () => {
      return (
        receivedSocketEvents.length >= 1 &&
        mockSendEmail.mock.calls.length >= 1 &&
        mockSendTelegram.mock.calls.length >= 1
      );
    });

    expect(receivedSocketEvents[0]?.title).toContain("Backend Node.js Intern #1");
    expect(mockSendEmail).toHaveBeenCalledTimes(1);
    expect(mockSendEmail.mock.calls[0]?.[0].toEmail).toBe(eligibleEmail);
    expect(mockSendTelegram).toHaveBeenCalledTimes(1);
    expect(mockSendTelegram.mock.calls[0]?.[0].chatId).toBe("998877665");

    // Ineligible 2025 student got ZERO notifications
    const ineligNotifs = await ineligAgent.get("/api/v1/alerts/notifications");
    expect(ineligNotifs.body.data.unreadCount).toBe(0);

    // Check unread notification history & deliveries for eligible student
    const notifListRes = await eligAgent.get("/api/v1/alerts/notifications");
    expect(notifListRes.status).toBe(200);
    expect(notifListRes.body.data.unreadCount).toBe(1);
    const notif1 = notifListRes.body.data.notifications[0];
    expect(notif1.deliveries.map((d: { status: string }) => d.status)).toEqual([
      "SENT",
      "SENT",
      "SENT"
    ]);

    // 2. Duplicate prevention: re-running pipeline on Job #1 creates ZERO duplicates
    const prisma = getPrismaClient();
    const job1Row = await prisma.job.findUniqueOrThrow({
      where: { slug: `${runKey}-backend-1` }
    });
    const dupReport = await runNewJobAlertPipeline(job1Row.id, {
      deliveryMode: "enqueue",
      candidateUserIds: [regElig.body.data.user.id],
      enqueueDeliveryFn: enqueueChannelDeliveryJob
    });
    expect(dupReport.notificationsCreated).toBe(0);
    expect(dupReport.skippedDuplicate).toBe(1);

    // Also test Step 1 direct expired validation (create expired DB row directly since ingestion skips already-expired jobs)
    const expiredRow = await prisma.job.create({
      data: {
        title: "Expired TypeScript Intern",
        slug: `${runKey}-expired-job`,
        description: "Backend API intern.",
        opportunityType: "INTERNSHIP",
        workMode: "HYBRID",
        location: "Bengaluru, Karnataka",
        canonicalUrl: `https://careers.razorpay.com/jobs/${runKey}/expired`,
        applyUrl: `https://careers.razorpay.com/apply/${runKey}/expired`,
        applicationUrl: `https://careers.razorpay.com/apply/${runKey}/expired`,
        sourceUrl: `https://careers.razorpay.com/jobs/${runKey}/expired`,
        sourcePlatform: "Greenhouse",
        status: "ACTIVE",
        deadlineAt: new Date("2025-01-01T00:00:00.000Z"),
        companyId: job1Row.companyId,
        sourceId: job1Row.sourceId
      },
      include: { company: { select: { id: true, name: true, slug: true, websiteUrl: true, logoUrl: true, industry: true, headquarters: true, isVerified: true } }, skills: { select: { id: true, name: true, normalizedName: true, isRequired: true } } }
    });
    expect(step1ValidateJobForAlerts(expiredRow).valid).toBe(false);

    // 3. Anti-spam daily quota check (maxAlertsPerDay = 2): ingest Job #2 (sent) & Job #3 (rate limited!)
    await request(app)
      .post("/api/v1/ingestion/ingest")
      .set("X-Ingestion-Token", TEST_INGEST_TOKEN)
      .send({
        sourceSlug,
        status: "COMPLETED",
        isFullSnapshot: false,
        items: [
          {
            externalId: `${runKey}-job-2`,
            slug: `${runKey}-backend-2`,
            title: "Backend Node.js Intern #2",
            companyName: "AlertPay India",
            companySlug,
            canonicalUrl: `https://careers.razorpay.com/jobs/${runKey}/job-2`,
            applyUrl: `https://careers.razorpay.com/apply/${runKey}/job-2`,
            opportunityType: "INTERNSHIP",
            workMode: "REMOTE",
            location: "Remote (India)",
            isIndiaRemote: true,
            eligibleBranches: ["CSE"],
            eligibleDegrees: ["B.Tech"],
            eligibleGradYears: [2029],
            skills: ["TypeScript", "PostgreSQL"],
            description: "Backend internship."
          }
        ]
      });

    await waitForCondition(async () => mockSendEmail.mock.calls.length >= 2);

    await request(app)
      .post("/api/v1/ingestion/ingest")
      .set("X-Ingestion-Token", TEST_INGEST_TOKEN)
      .send({
        sourceSlug,
        status: "COMPLETED",
        isFullSnapshot: false,
        items: [
          {
            externalId: `${runKey}-job-3`,
            slug: `${runKey}-backend-3`,
            title: "Backend Node.js Intern #3 (Rate Limited)",
            companyName: "AlertPay India",
            companySlug,
            canonicalUrl: `https://careers.razorpay.com/jobs/${runKey}/job-3`,
            applyUrl: `https://careers.razorpay.com/apply/${runKey}/job-3`,
            opportunityType: "INTERNSHIP",
            workMode: "REMOTE",
            location: "Remote (India)",
            isIndiaRemote: true,
            eligibleBranches: ["CSE"],
            eligibleDegrees: ["B.Tech"],
            eligibleGradYears: [2029],
            skills: ["TypeScript", "PostgreSQL"],
            description: "Third alert in 24h blocked by rate cap."
          }
        ]
      });

    const job3Row = await prisma.job.findUniqueOrThrow({
      where: { slug: `${runKey}-backend-3` }
    });
    await waitForCondition(async () => {
      const m = await prisma.jobMatch.findUnique({
        where: {
          userId_jobId: {
            userId: regElig.body.data.user.id,
            jobId: job3Row.id
          }
        }
      });
      return Boolean(m);
    });

    // Give any queued work a brief beat and verify notification count never exceeded daily cap of 2
    await new Promise((r) => setTimeout(r, 250));
    const listAfter3 = await eligAgent.get("/api/v1/alerts/notifications");
    expect(listAfter3.body.data.unreadCount).toBe(2);
    expect(mockSendEmail).toHaveBeenCalledTimes(2);

    // 4. Mark single notification read + mark all read
    const readOne = await eligAgent.patch(
      `/api/v1/alerts/notifications/${notif1.id}/read`
    );
    expect(readOne.status).toBe(200);
    expect(readOne.body.data.isRead).toBe(true);

    const unreadFilter = await eligAgent.get(
      "/api/v1/alerts/notifications?unreadOnly=true"
    );
    expect(unreadFilter.body.data.unreadCount).toBe(1);
    expect(unreadFilter.body.data.notifications).toHaveLength(1);

    const readAll = await eligAgent.post("/api/v1/alerts/notifications/read-all");
    expect(readAll.status).toBe(200);
    expect(readAll.body.data.markedCount).toBe(1);

    // 5. Saved searches management (update & delete)
    const toggleSearch = await eligAgent
      .patch(`/api/v1/alerts/saved-searches/${savedSearchRes.body.data.id}`)
      .send({ alertsEnabled: false });
    expect(toggleSearch.status).toBe(200);
    expect(toggleSearch.body.data.alertsEnabled).toBe(false);

    const delSearch = await eligAgent.delete(
      `/api/v1/alerts/saved-searches/${savedSearchRes.body.data.id}`
    );
    expect(delSearch.status).toBe(200);

    clientSocket.disconnect();
  }, 20000);

  it("handles transient retries (exponential backoff) and permanent delivery failures via BullMQ worker", async () => {
    const prisma = getPrismaClient();
    const user = await prisma.user.findUniqueOrThrow({
      where: { email: eligibleEmail }
    });
    const company = await prisma.company.findUniqueOrThrow({
      where: { slug: companySlug }
    });
    const source = await prisma.jobSource.findUniqueOrThrow({
      where: { slug: sourceSlug }
    });

    // Ensure quota allows 1 more alert cleanly by increasing maxAlertsPerDay
    await prisma.userPreference.update({
      where: { userId: user.id },
      data: { maxAlertsPerDay: 10, telegramAlertsEnabled: true }
    });

    const retryJob = await prisma.job.create({
      data: {
        title: "Retry Resilience Backend Intern",
        slug: `${runKey}-retry-job`,
        companyId: company.id,
        sourceId: source.id,
        externalId: `${runKey}-retry-ext`,
        canonicalUrl: `https://careers.razorpay.com/jobs/${runKey}/retry`,
        applyUrl: `https://careers.razorpay.com/apply/${runKey}/retry`,
        opportunityType: "INTERNSHIP",
        workMode: "HYBRID",
        status: "ACTIVE",
        location: "Bengaluru, Karnataka",
        eligibleBranches: ["CSE"],
        eligibleDegrees: ["B.Tech"],
        eligibleGradYears: [2029],
        description: "TypeScript & Node.js.",
        skills: {
          create: [{ name: "TypeScript", normalizedName: "typescript" }]
        }
      }
    });

    // Email fails transiently once, then succeeds on BullMQ retry attempt 2; Telegram fails permanently
    mockSendEmail
      .mockRejectedValueOnce(new TransientDeliveryError("SMTP 503 temporary error"))
      .mockResolvedValue({ messageId: "recovered-email-id" });
    mockSendTelegram.mockRejectedValue(
      new PermanentDeliveryError("Bot blocked by user (403)")
    );

    const report = await runNewJobAlertPipeline(retryJob.id, {
      deliveryMode: "enqueue",
      candidateUserIds: [user.id],
      enqueueDeliveryFn: enqueueChannelDeliveryJob
    });
    expect(report.notificationsCreated).toBe(1);

    const emailDeliveryId = report.queuedDeliveries.find(
      (d) => d.channel === "EMAIL"
    )!.deliveryId;
    const tgDeliveryId = report.queuedDeliveries.find(
      (d) => d.channel === "TELEGRAM"
    )!.deliveryId;

    await waitForCondition(async () => {
      const [em, tg] = await Promise.all([
        prisma.notificationDelivery.findUnique({ where: { id: emailDeliveryId } }),
        prisma.notificationDelivery.findUnique({ where: { id: tgDeliveryId } })
      ]);
      return em?.status === "SENT" && tg?.status === "FAILED";
    }, 10000);

    const [finalEmail, finalTg] = await Promise.all([
      prisma.notificationDelivery.findUniqueOrThrow({ where: { id: emailDeliveryId } }),
      prisma.notificationDelivery.findUniqueOrThrow({ where: { id: tgDeliveryId } })
    ]);

    expect(finalEmail.status).toBe("SENT");
    expect(finalEmail.attempts).toBe(2);
    expect(finalEmail.providerMessageId).toBe("recovered-email-id");

    expect(finalTg.status).toBe("FAILED");
    expect(finalTg.attempts).toBe(1);
    expect(finalTg.lastError).toContain("Bot blocked by user");
  }, 15000);
});

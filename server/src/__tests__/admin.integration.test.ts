import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { resetEnvCacheForTests } from "../config/env";
import { disconnectPrisma, getPrismaClient } from "../config/prisma";
import { setSourceRetryExecutorForTests } from "../modules/admin/admin.service";

const runKey = `adm9-${Date.now()}`;
const studentEmail = `${runKey}-student@likely-test.invalid`;
const adminEmail = `${runKey}-admin@likely-test.invalid`;
const primarySourceSlug = `${runKey}-greenhouse`;
const failingSourceSlug = `${runKey}-ashby`;
const companySlug = `${runKey}-company`;

let primarySourceId = "";
let failingSourceId = "";
let activeJobId = "";
let closedJobId = "";
let studentUserId = "";
let adminUserId = "";

beforeAll(async () => {
  process.env.NODE_ENV = "test";
  process.env.DATABASE_URL =
    process.env.DATABASE_URL ||
    "postgresql://likely:likely_dev_password@localhost:5432/likely_dev?schema=public";
  process.env.JWT_SECRET =
    process.env.JWT_SECRET || "test-only-jwt-signing-key-minimum-32-chars";
  resetEnvCacheForTests();

  const prisma = getPrismaClient();

  const primarySource = await prisma.jobSource.create({
    data: {
      name: `${runKey} Primary Source`,
      slug: primarySourceSlug,
      sourceType: "ATS_FEED",
      adapterType: "greenhouse",
      baseUrl: "https://boards-api.greenhouse.io/v1/boards/acmeindia",
      isActive: true,
      healthStatus: "DEGRADED",
      consecutiveFailures: 2,
      lastFetchedAt: new Date(),
      lastSuccessAt: new Date(Date.now() - 3600_000),
      rateLimitMs: 1200,
      config: {
        board_token: "acme-india",
        company_slug: "acme-india",
        india_only: true,
        apiKey: "SUPER-SECRET-API-KEY-999",
        authHeader: "Bearer super-secret-bearer-token-xyz",
        webhookEndpoint: "https://svc:secretpass123@hooks.partner.invalid/callback",
        callbackNote: "Sync hook https://svc:secretpass123@hooks.partner.invalid/callback"
      }
    }
  });
  primarySourceId = primarySource.id;

  const failingSource = await prisma.jobSource.create({
    data: {
      name: `${runKey} Failing Source`,
      slug: failingSourceSlug,
      sourceType: "ATS_FEED",
      adapterType: "ashby",
      baseUrl: "https://api.ashbyhq.com/posting-api/job-board/failindia",
      isActive: true,
      healthStatus: "FAILING",
      consecutiveFailures: 4,
      lastFetchedAt: new Date(),
      lastErrorMessage: "Upstream 502 Bad Gateway",
      rateLimitMs: 2000
    }
  });
  failingSourceId = failingSource.id;

  const company = await prisma.company.create({
    data: {
      name: `${runKey} Acme India`,
      slug: companySlug,
      headquarters: "Bengaluru, Karnataka",
      isVerified: true
    }
  });

  const activeJob = await prisma.job.create({
    data: {
      title: `${runKey} Platform Engineer Intern`,
      slug: `${runKey}-platform-intern`,
      companyId: company.id,
      sourceId: primarySource.id,
      externalId: `${runKey}-ext-1`,
      canonicalUrl: `https://example.invalid/${runKey}/platform-intern`,
      applyUrl: `https://example.invalid/apply/${runKey}/platform-intern`,
      opportunityType: "INTERNSHIP",
      workMode: "HYBRID",
      status: "ACTIVE",
      location: "Bengaluru, Karnataka",
      minCgpa: 7.5,
      eligibleBranches: ["CSE", "IT"],
      eligibleDegrees: ["B.Tech"],
      eligibleGradYears: [2027],
      stipendMin: 45000,
      stipendMax: 60000,
      description: "Build TypeScript and Node.js backend systems.",
      postedAt: new Date(),
      skills: {
        create: [
          { name: "TypeScript", normalizedName: "typescript", isRequired: true },
          { name: "Node.js", normalizedName: "nodejs", isRequired: true }
        ]
      }
    }
  });
  activeJobId = activeJob.id;

  const closedJob = await prisma.job.create({
    data: {
      title: `${runKey} Closed Role`,
      slug: `${runKey}-closed-role`,
      companyId: company.id,
      sourceId: primarySource.id,
      externalId: `${runKey}-ext-2`,
      canonicalUrl: `https://example.invalid/${runKey}/closed-role`,
      applyUrl: `https://example.invalid/apply/${runKey}/closed-role`,
      opportunityType: "FRESHER_JOB",
      workMode: "ONSITE",
      status: "POSSIBLY_CLOSED",
      location: "Hyderabad, Telangana",
      eligibleGradYears: [2026],
      description: "Full-time graduate engineer role.",
      postedAt: new Date()
    }
  });
  closedJobId = closedJob.id;

  await prisma.fetchRun.createMany({
    data: [
      {
        sourceId: primarySource.id,
        status: "COMPLETED",
        startedAt: new Date(),
        finishedAt: new Date(),
        durationMs: 420,
        itemsFound: 10,
        itemsCreated: 2,
        itemsUpdated: 1,
        itemsSkipped: 7,
        metadata: { adapter: "greenhouse" }
      },
      {
        sourceId: failingSource.id,
        status: "FAILED",
        startedAt: new Date(),
        finishedAt: new Date(),
        durationMs: 1850,
        itemsFound: 0,
        errorMessage: "HTTP 502 from Ashby board API",
        metadata: {
          adapter: "ashby",
          secretToken: "HIDDEN_RUN_SECRET_XYZ",
          dsn: "postgresql://admin:dbSecret99@internal.db:5432/prod"
        }
      }
    ]
  });
});

afterAll(async () => {
  setSourceRetryExecutorForTests(null);
  const prisma = getPrismaClient();
  const userIds = [studentUserId, adminUserId].filter(Boolean);

  await prisma.job.deleteMany({ where: { id: { in: [activeJobId, closedJobId] } } });
  if (userIds.length > 0) {
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  }
  await prisma.jobSource.deleteMany({
    where: { id: { in: [primarySourceId, failingSourceId] } }
  });
  await prisma.company.deleteMany({ where: { slug: companySlug } });
  await disconnectPrisma();
});

describe("Phase 9 Admin RBAC, Secret Redaction, Monitoring & Audit Logs", () => {
  const app = createApp({
    healthDeps: {
      checkDatabase: async () => ({ status: "up", latencyMs: 1 }),
      checkRedis: async () => ({ status: "not_configured" })
    }
  });

  it("enforces authentication and ADMIN role across all /api/v1/admin endpoints", async () => {
    // 1. Unauthenticated access rejected with 401
    const unauthOverview = await request(app).get("/api/v1/admin/overview");
    expect(unauthOverview.status).toBe(401);

    const unauthPatch = await request(app)
      .patch(`/api/v1/admin/sources/${primarySourceId}`)
      .send({ isActive: false });
    expect(unauthPatch.status).toBe(401);

    // 2. Register STUDENT and ADMIN users
    const studentAgent = request.agent(app);
    const regStudent = await studentAgent.post("/api/v1/auth/register").send({
      fullName: "Aarav Student",
      email: studentEmail,
      password: "Password123"
    });
    expect(regStudent.status).toBe(201);
    studentUserId = regStudent.body.data.user.id as string;

    const adminAgent = request.agent(app);
    const regAdmin = await adminAgent.post("/api/v1/auth/register").send({
      fullName: "Priya Admin",
      email: adminEmail,
      password: "AdminPassword123"
    });
    expect(regAdmin.status).toBe(201);
    adminUserId = regAdmin.body.data.user.id as string;

    // Seed notification + delivery rows linked to student & activeJob so notification stats are exercised
    const prisma = getPrismaClient();
    const notification = await prisma.notification.create({
      data: {
        userId: studentUserId,
        jobId: activeJobId,
        type: "JOB_MATCH",
        title: "New Platform Engineer Match",
        body: "88% match score",
        isRead: false
      }
    });
    await prisma.notificationDelivery.createMany({
      data: [
        {
          notificationId: notification.id,
          channel: "EMAIL",
          status: "SENT",
          attempts: 1,
          sentAt: new Date()
        },
        {
          notificationId: notification.id,
          channel: "TELEGRAM",
          status: "FAILED",
          attempts: 2,
          lastError: "Bot timeout"
        }
      ]
    });

    // Promote admin user in DB and re-login so JWT/session reflects ADMIN
    await prisma.user.update({
      where: { id: adminUserId },
      data: { role: "ADMIN" }
    });
    await adminAgent.post("/api/v1/auth/logout");
    const loginAdmin = await adminAgent.post("/api/v1/auth/login").send({
      email: adminEmail,
      password: "AdminPassword123"
    });
    expect(loginAdmin.status).toBe(200);
    expect(loginAdmin.body.data.user.role).toBe("ADMIN");

    // 3. STUDENT user receives 403 FORBIDDEN on every admin route
    const studentChecks = await Promise.all([
      studentAgent.get("/api/v1/admin/overview"),
      studentAgent.get("/api/v1/admin/sources"),
      studentAgent.patch(`/api/v1/admin/sources/${primarySourceId}`).send({ isActive: false }),
      studentAgent.post(`/api/v1/admin/sources/${primarySourceId}/retry`),
      studentAgent.get("/api/v1/admin/fetch-runs"),
      studentAgent.get("/api/v1/admin/jobs"),
      studentAgent.get(`/api/v1/admin/jobs/${activeJobId}`),
      studentAgent
        .patch(`/api/v1/admin/jobs/${activeJobId}/review`)
        .send({ needsReview: true }),
      studentAgent.get("/api/v1/admin/audit-logs")
    ]);

    for (const res of studentChecks) {
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe("FORBIDDEN");
    }

    // 4. ADMIN user fetches overview metrics, worker status & notification statistics
    const overviewRes = await adminAgent.get("/api/v1/admin/overview");
    expect(overviewRes.status).toBe(200);
    const overview = overviewRes.body.data;
    expect(overview.totalJobs).toBeGreaterThanOrEqual(2);
    expect(overview.activeJobs).toBeGreaterThanOrEqual(1);
    expect(overview.possiblyClosedJobs).toBeGreaterThanOrEqual(1);
    expect(overview.jobsDiscoveredToday).toBeGreaterThanOrEqual(2);
    expect(overview.duplicateCountTotal).toBeGreaterThanOrEqual(7);
    expect(overview.duplicateCountToday).toBeGreaterThanOrEqual(7);
    expect(overview.sourceHealthCounts.DEGRADED).toBeGreaterThanOrEqual(1);
    expect(overview.sourceHealthCounts.FAILING).toBeGreaterThanOrEqual(1);
    expect(["up", "not_configured", "down"]).toContain(
      overview.workerStatus.redisStatus
    );
    expect(typeof overview.workerStatus.notificationWorkerRunning).toBe("boolean");
    expect(overview.workerStatus.queues.map((q: { name: string }) => q.name)).toEqual([
      "likely-job-ingestion",
      "likely-notification-dispatch",
      "likely-resume-matching"
    ]);
    expect(overview.notificationStats.totalNotifications).toBeGreaterThanOrEqual(1);
    expect(overview.notificationStats.deliveriesByChannel.EMAIL.sent).toBeGreaterThanOrEqual(1);
    expect(overview.notificationStats.deliveriesByChannel.TELEGRAM.failed).toBeGreaterThanOrEqual(1);
  });

  it("never exposes credentials or internal secrets in sources or failed fetch logs", async () => {
    const adminAgent = request.agent(app);
    await adminAgent.post("/api/v1/auth/login").send({
      email: adminEmail,
      password: "AdminPassword123"
    });

    const sourcesRes = await adminAgent.get("/api/v1/admin/sources");
    expect(sourcesRes.status).toBe(200);
    const primary = sourcesRes.body.data.find(
      (s: { id: string }) => s.id === primarySourceId
    );
    expect(primary).toBeDefined();
    expect(primary.safeConfig.board_token).toBe("acme-india");
    expect(primary.safeConfig.company_slug).toBe("acme-india");
    expect(primary.safeConfig.india_only).toBe(true);
    expect(primary.safeConfig.apiKey).toBe("[REDACTED]");
    expect(primary.safeConfig.authHeader).toBe("[REDACTED]");
    expect(primary.safeConfig.webhookEndpoint).toBe("[REDACTED]");
    expect(primary.safeConfig.callbackNote).toBe(
      "Sync hook https://[REDACTED]@hooks.partner.invalid/callback"
    );

    const failedRunsRes = await adminAgent.get(
      `/api/v1/admin/fetch-runs?status=FAILED&sourceId=${failingSourceId}`
    );
    expect(failedRunsRes.status).toBe(200);
    expect(failedRunsRes.body.data.length).toBeGreaterThanOrEqual(1);
    const failedRun = failedRunsRes.body.data[0];
    expect(failedRun.status).toBe("FAILED");
    expect(failedRun.sourceSlug).toBe(failingSourceSlug);
    expect(failedRun.errorMessage).toContain("502");
    expect(failedRun.metadata.adapter).toBe("ashby");
    expect(failedRun.metadata.secretToken).toBe("[REDACTED]");
    expect(failedRun.metadata.dsn).toBe("[REDACTED]");

    const combinedSerialized =
      JSON.stringify(sourcesRes.body) + JSON.stringify(failedRunsRes.body);
    expect(combinedSerialized).not.toContain("SUPER-SECRET-API-KEY-999");
    expect(combinedSerialized).not.toContain("super-secret-bearer-token-xyz");
    expect(combinedSerialized).not.toContain("secretpass123");
    expect(combinedSerialized).not.toContain("HIDDEN_RUN_SECRET_XYZ");
    expect(combinedSerialized).not.toContain("dbSecret99");
    expect(combinedSerialized).not.toContain("passwordHash");
  });

  it("handles source disable/enable, retry guards, job inspection/review, and audit logging", async () => {
    const adminAgent = request.agent(app);
    await adminAgent.post("/api/v1/auth/login").send({
      email: adminEmail,
      password: "AdminPassword123"
    });

    // 1. Disable source & verify audit log entry
    const disableRes = await adminAgent
      .patch(`/api/v1/admin/sources/${primarySourceId}`)
      .send({
        isActive: false,
        rateLimitMs: 2500,
        reason: "Pausing upstream rate limit spike"
      });
    expect(disableRes.status).toBe(200);
    expect(disableRes.body.data.isActive).toBe(false);
    expect(disableRes.body.data.rateLimitMs).toBe(2500);

    // 2. Retrying disabled source returns 400 SOURCE_DISABLED
    const disabledRetryRes = await adminAgent.post(
      `/api/v1/admin/sources/${primarySourceId}/retry`
    );
    expect(disabledRetryRes.status).toBe(400);
    expect(disabledRetryRes.body.error.code).toBe("SOURCE_DISABLED");

    // 3. Re-enable source & execute manual retry via test hook
    const enableRes = await adminAgent
      .patch(`/api/v1/admin/sources/${primarySourceId}`)
      .send({ isActive: true, reason: "Resuming healthy schedule" });
    expect(enableRes.status).toBe(200);
    expect(enableRes.body.data.isActive).toBe(true);

    try {
      setSourceRetryExecutorForTests(async (src) => ({
        mode: "executed",
        message: `Executed manual test retry for ${src.slug}`,
        fetchRun: null
      }));

      const retryRes = await adminAgent.post(
        `/api/v1/admin/sources/${primarySourceId}/retry`
      );
      expect(retryRes.status).toBe(200);
      expect(retryRes.body.data.mode).toBe("executed");
      expect(retryRes.body.data.message).toContain(primarySourceSlug);
    } finally {
      setSourceRetryExecutorForTests(null);
    }

    // 4. Inspect normalized jobs & flag/resolve an incorrect listing
    const listJobsRes = await adminAgent.get(
      `/api/v1/admin/jobs?search=${encodeURIComponent(runKey)}`
    );
    expect(listJobsRes.status).toBe(200);
    expect(listJobsRes.body.data.length).toBe(2);

    const inspectRes = await adminAgent.get(`/api/v1/admin/jobs/${activeJobId}`);
    expect(inspectRes.status).toBe(200);
    expect(inspectRes.body.data.id).toBe(activeJobId);
    expect(inspectRes.body.data.canonicalUrl).toContain(runKey);
    expect(inspectRes.body.data.eligibleGradYears).toEqual([2027]);
    expect(inspectRes.body.data.skills.length).toBe(2);
    expect(inspectRes.body.data.needsReview).toBe(false);

    const flagRes = await adminAgent
      .patch(`/api/v1/admin/jobs/${activeJobId}/review`)
      .send({
        needsReview: true,
        reviewReason: "Apply URL returned 404 during QA check",
        nextStatus: "POSSIBLY_CLOSED"
      });
    expect(flagRes.status).toBe(200);
    expect(flagRes.body.data.needsReview).toBe(true);
    expect(flagRes.body.data.reviewReason).toBe(
      "Apply URL returned 404 during QA check"
    );
    expect(flagRes.body.data.status).toBe("POSSIBLY_CLOSED");
    expect(flagRes.body.data.flaggedAt).not.toBeNull();

    const flaggedFilterRes = await adminAgent.get(
      `/api/v1/admin/jobs?needsReview=true&sourceId=${primarySourceId}`
    );
    expect(flaggedFilterRes.status).toBe(200);
    expect(
      flaggedFilterRes.body.data.some((j: { id: string }) => j.id === activeJobId)
    ).toBe(true);

    const prisma = getPrismaClient();
    const historyEntry = await prisma.jobHistory.findFirst({
      where: { jobId: activeJobId, action: "FLAGGED_FOR_REVIEW" }
    });
    expect(historyEntry).not.toBeNull();

    const resolveRes = await adminAgent
      .patch(`/api/v1/admin/jobs/${activeJobId}/review`)
      .send({
        needsReview: false,
        nextStatus: "ACTIVE",
        reviewReason: "Official URL confirmed active"
      });
    expect(resolveRes.status).toBe(200);
    expect(resolveRes.body.data.needsReview).toBe(false);
    expect(resolveRes.body.data.reviewReason).toBeNull();
    expect(resolveRes.body.data.status).toBe("ACTIVE");

    // 5. Verify full audit log history
    const auditRes = await adminAgent.get("/api/v1/admin/audit-logs?limit=50");
    expect(auditRes.status).toBe(200);
    const logs = auditRes.body.data as Array<{
      action: string;
      targetId: string;
      adminEmail: string;
    }>;

    const actionsForRun = logs
      .filter(
        (l) =>
          l.adminEmail === adminEmail &&
          (l.targetId === primarySourceId || l.targetId === activeJobId)
      )
      .map((l) => l.action);

    expect(actionsForRun).toContain("SOURCE_DISABLED");
    expect(actionsForRun).toContain("SOURCE_ENABLED");
    expect(actionsForRun).toContain("SOURCE_RETRY_TRIGGERED");
    expect(actionsForRun).toContain("JOB_FLAGGED_FOR_REVIEW");
    expect(actionsForRun).toContain("JOB_REVIEW_RESOLVED");
  });
});

import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { resetEnvCacheForTests } from "../config/env";
import { disconnectPrisma, getPrismaClient } from "../config/prisma";

const TEST_TOKEN = "test-only-ingestion-service-token-1234";
const runKey = `ing-${Date.now()}`;
const sourcePrimarySlug = `${runKey}-greenhouse`;
const sourceSecondarySlug = `${runKey}-careers`;
const testCompanySlug = `${runKey}-acme-india`;

beforeAll(() => {
  process.env.NODE_ENV = "test";
  process.env.DATABASE_URL =
    process.env.DATABASE_URL ||
    "postgresql://likely:likely_dev_password@localhost:5432/likely_dev?schema=public";
  process.env.JWT_SECRET =
    process.env.JWT_SECRET ||
    "test-only-jwt-signing-key-minimum-32-chars";
  process.env.INGESTION_API_KEY = TEST_TOKEN;
  resetEnvCacheForTests();
});

afterAll(async () => {
  const prisma = getPrismaClient();
  await prisma.job.deleteMany({
    where: {
      source: { slug: { in: [sourcePrimarySlug, sourceSecondarySlug] } }
    }
  });
  await prisma.jobSource.deleteMany({
    where: { slug: { in: [sourcePrimarySlug, sourceSecondarySlug] } }
  });
  await prisma.company.deleteMany({
    where: { slug: testCompanySlug }
  });
  await disconnectPrisma();
});

describe("Ingestion backend integration", () => {
  const app = createApp({
    healthDeps: {
      checkDatabase: async () => ({ status: "up", latencyMs: 1 }),
      checkRedis: async () => ({ status: "not_configured" })
    }
  });

  const sampleJob = {
    externalId: `${runKey}-ext-1`,
    slug: `${runKey}-swe-intern`,
    title: "Software Engineering Intern",
    companyName: "Acme India Test",
    companySlug: testCompanySlug,
    companyWebsiteUrl: "https://example.invalid/acme",
    canonicalUrl: `https://boards.greenhouse.io/acme/jobs/${runKey}?utm_source=test`,
    applyUrl: `https://boards.greenhouse.io/acme/jobs/${runKey}#app`,
    opportunityType: "INTERNSHIP" as const,
    workMode: "HYBRID" as const,
    location: "Bengaluru, India",
    isIndiaRemote: false,
    stipendMin: 40000,
    stipendMax: 50000,
    ctcMinLpa: null,
    ctcMaxLpa: null,
    minCgpa: 7.5,
    eligibleBranches: ["CSE", "IT"],
    eligibleDegrees: ["B.Tech", "M.Tech"],
    eligibleGradYears: [2026, 2027],
    skills: ["Python", "PostgreSQL"],
    description: "Build backend data services in Bengaluru for 2026/2027 graduates."
  };

  it("rejects unauthenticated ingestion writes", async () => {
    const res = await request(app)
      .post("/api/v1/ingestion/sources/sync")
      .send({ sources: [] });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("INVALID_INGESTION_TOKEN");
  });

  it("syncs sources, ingests jobs, exposes them via /jobs, deduplicates, tracks changes, and handles disappearance & health", async () => {
    // 1. Sync two sources
    const syncRes = await request(app)
      .post("/api/v1/ingestion/sources/sync")
      .set("X-Ingestion-Token", TEST_TOKEN)
      .send({
        sources: [
          {
            name: "Acme Greenhouse",
            slug: sourcePrimarySlug,
            sourceType: "ATS_FEED",
            adapterType: "greenhouse",
            baseUrl: "https://boards-api.greenhouse.io/v1/boards/acme/jobs",
            isActive: true,
            rateLimitMs: 500,
            respectRobotsTxt: true
          },
          {
            name: "Acme Careers",
            slug: sourceSecondarySlug,
            sourceType: "COMPANY_CAREERS",
            adapterType: "generic_careers",
            baseUrl: "https://example.invalid/acme/careers",
            isActive: true,
            rateLimitMs: 1000,
            respectRobotsTxt: true
          }
        ]
      });

    expect(syncRes.status).toBe(200);
    expect(syncRes.body.data).toHaveLength(2);

    // 2. First ingestion creates job and sets source HEALTHY
    const firstIngest = await request(app)
      .post("/api/v1/ingestion/ingest")
      .set("X-Ingestion-Token", TEST_TOKEN)
      .send({
        sourceSlug: sourcePrimarySlug,
        status: "COMPLETED",
        isFullSnapshot: true,
        durationMs: 145,
        items: [sampleJob]
      });

    expect(firstIngest.status).toBe(200);
    expect(firstIngest.body.data.fetchRun.itemsCreated).toBe(1);
    expect(firstIngest.body.data.source.healthStatus).toBe("HEALTHY");
    expect(firstIngest.body.data.source.lastFetchedAt).toBeTruthy();

    // Verify unauthenticated GET /api/v1/jobs is blocked (401), and authenticated student sees it
    const unauthJobs = await request(app).get(
      `/api/v1/jobs?sourceSlug=${sourcePrimarySlug}`
    );
    expect(unauthJobs.status).toBe(401);

    const studentAgent = request.agent(app);
    await studentAgent.post("/api/v1/auth/register").send({
      fullName: "Ingestion Viewer",
      email: `${runKey}-viewer@likely-test.invalid`,
      password: "Password123"
    });

    const jobsRes = await studentAgent.get(
      `/api/v1/jobs?sourceSlug=${sourcePrimarySlug}`
    );
    expect(jobsRes.status).toBe(200);
    expect(jobsRes.body.data).toHaveLength(1);
    expect(jobsRes.body.data[0].title).toBe("Software Engineering Intern");
    expect(jobsRes.body.data[0].skills.map((s: { name: string }) => s.name)).toEqual(
      expect.arrayContaining(["Python", "PostgreSQL"])
    );

    // 3. Re-ingesting identical job produces zero creates/updates
    const repeatIngest = await request(app)
      .post("/api/v1/ingestion/ingest")
      .set("X-Ingestion-Token", TEST_TOKEN)
      .send({
        sourceSlug: sourcePrimarySlug,
        status: "COMPLETED",
        isFullSnapshot: true,
        items: [sampleJob]
      });
    expect(repeatIngest.status).toBe(200);
    expect(repeatIngest.body.data.fetchRun.itemsCreated).toBe(0);
    expect(repeatIngest.body.data.fetchRun.itemsUpdated).toBe(0);

    // 4. Cross-source canonical URL deduplication skips duplicate
    const crossSourceIngest = await request(app)
      .post("/api/v1/ingestion/ingest")
      .set("X-Ingestion-Token", TEST_TOKEN)
      .send({
        sourceSlug: sourceSecondarySlug,
        status: "COMPLETED",
        isFullSnapshot: false,
        items: [
          {
            ...sampleJob,
            externalId: `${runKey}-other-ext`,
            slug: `${runKey}-other-slug`,
            // Same URL without utm_source and with trailing slash
            canonicalUrl: `https://boards.greenhouse.io/acme/jobs/${runKey}/`
          }
        ]
      });
    expect(crossSourceIngest.status).toBe(200);
    expect(crossSourceIngest.body.data.fetchRun.itemsCreated).toBe(0);
    expect(crossSourceIngest.body.data.fetchRun.itemsSkipped).toBe(1);

    // 5. Job change detection records UPDATED JobHistory
    const changedIngest = await request(app)
      .post("/api/v1/ingestion/ingest")
      .set("X-Ingestion-Token", TEST_TOKEN)
      .send({
        sourceSlug: sourcePrimarySlug,
        status: "COMPLETED",
        isFullSnapshot: true,
        items: [
          {
            ...sampleJob,
            stipendMax: 60000,
            skills: ["Python", "PostgreSQL", "Docker"]
          }
        ]
      });
    expect(changedIngest.status).toBe(200);
    expect(changedIngest.body.data.fetchRun.itemsUpdated).toBe(1);

    // 6. Disappeared listing in full snapshot becomes POSSIBLY_CLOSED
    const disappearedIngest = await request(app)
      .post("/api/v1/ingestion/ingest")
      .set("X-Ingestion-Token", TEST_TOKEN)
      .send({
        sourceSlug: sourcePrimarySlug,
        status: "COMPLETED",
        isFullSnapshot: true,
        items: []
      });
    expect(disappearedIngest.status).toBe(200);
    expect(disappearedIngest.body.data.fetchRun.itemsMarkedClosed).toBe(1);

    const activeAfterClose = await studentAgent.get(
      `/api/v1/jobs?sourceSlug=${sourcePrimarySlug}`
    );
    expect(activeAfterClose.body.data).toHaveLength(0);

    const closedQuery = await studentAgent.get(
      `/api/v1/jobs?sourceSlug=${sourcePrimarySlug}&status=POSSIBLY_CLOSED`
    );
    expect(closedQuery.body.data).toHaveLength(1);
    expect(closedQuery.body.data[0].status).toBe("POSSIBLY_CLOSED");

    // 7. Reappearing listing reopens to ACTIVE
    const reopenIngest = await request(app)
      .post("/api/v1/ingestion/ingest")
      .set("X-Ingestion-Token", TEST_TOKEN)
      .send({
        sourceSlug: sourcePrimarySlug,
        status: "COMPLETED",
        isFullSnapshot: true,
        items: [
          {
            ...sampleJob,
            stipendMax: 60000,
            skills: ["Python", "PostgreSQL", "Docker"]
          }
        ]
      });
    expect(reopenIngest.status).toBe(200);
    expect(reopenIngest.body.data.fetchRun.itemsUpdated).toBe(1);

    // 8. Failed runs track DEGRADED -> FAILING health without closing active jobs
    for (let i = 1; i <= 3; i += 1) {
      const failRes = await request(app)
        .post("/api/v1/ingestion/ingest")
        .set("X-Ingestion-Token", TEST_TOKEN)
        .send({
          sourceSlug: sourcePrimarySlug,
          status: "FAILED",
          errorMessage: `HTTP 503 upstream failure #${i}`
        });
      expect(failRes.status).toBe(200);
      expect(failRes.body.data.source.consecutiveFailures).toBe(i);
      expect(failRes.body.data.source.healthStatus).toBe(
        i >= 3 ? "FAILING" : "DEGRADED"
      );
    }

    // Verify JobHistory & FetchRun records exist in PostgreSQL
    const prisma = getPrismaClient();
    const history = await prisma.jobHistory.findMany({
      where: { job: { source: { slug: sourcePrimarySlug } } },
      orderBy: { createdAt: "asc" }
    });
    expect(history.map((h) => h.action)).toEqual([
      "CREATED",
      "UPDATED",
      "MARKED_POSSIBLY_CLOSED",
      "REOPENED"
    ]);

    const runsRes = await request(app).get(
      `/api/v1/ingestion/runs?sourceSlug=${sourcePrimarySlug}&limit=10`
    );
    expect(runsRes.status).toBe(200);
    expect(runsRes.body.data.length).toBeGreaterThanOrEqual(7);
  });

  it("enforces approved source allowlist, skips invalid/expired jobs, auto-expires past deadlines, and serves live stats", async () => {
    const app = createApp();
    const prisma = getPrismaClient();

    // 1. Reject unapproved adapters such as lever or naukri
    const unapprovedSync = await request(app)
      .post("/api/v1/ingestion/sources/sync")
      .set("X-Ingestion-Token", TEST_TOKEN)
      .send({
        sources: [
          {
            name: "Unapproved Lever",
            slug: `unapproved-lever-${Date.now()}`,
            sourceType: "ATS_FEED",
            adapterType: "lever",
            baseUrl: "https://api.lever.co/v0/postings/example",
            companyName: "Example Co",
            companySlug: `example-co-${Date.now()}`
          }
        ]
      });
    expect(unapprovedSync.status).toBe(422);

    // 2. Skip invalid placeholder URLs & expired deadlines, while auto-expiring existing ACTIVE past-deadline job
    const pastDeadlineJob = await prisma.job.create({
      data: {
        title: "Past Deadline Intern",
        slug: `past-deadline-intern-${Date.now()}`,
        description: "Test past deadline expiration",
        opportunityType: "INTERNSHIP",
        workMode: "ONSITE",
        location: "Bengaluru, India",
        canonicalUrl: `https://boards.greenhouse.io/acme-india/jobs/past-${Date.now()}`,
        applyUrl: `https://boards.greenhouse.io/acme-india/jobs/past-${Date.now()}`,
        applicationUrl: `https://boards.greenhouse.io/acme-india/jobs/past-${Date.now()}`,
        sourceUrl: `https://boards.greenhouse.io/acme-india/jobs/past-${Date.now()}`,
        sourcePlatform: "Greenhouse",
        status: "ACTIVE",
        deadlineAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
        company: {
          connect: { slug: testCompanySlug }
        },
        source: {
          connect: { slug: sourcePrimarySlug }
        }
      }
    });

    const ingestInvalidRes = await request(app)
      .post("/api/v1/ingestion/ingest")
      .set("X-Ingestion-Token", TEST_TOKEN)
      .send({
        sourceSlug: sourcePrimarySlug,
        status: "COMPLETED",
        isFullSnapshot: false,
        items: [
          {
            externalId: "invalid-placeholder-1",
            slug: `bad-placeholder-job-${Date.now()}`,
            title: "Bad Placeholder Job",
            companyName: "Acme India Test",
            companySlug: testCompanySlug,
            applyUrl: "https://example.invalid/apply/bad",
            canonicalUrl: "https://example.invalid/jobs/bad",
            location: "Bengaluru, India",
            description: "Should be skipped",
            opportunityType: "INTERNSHIP",
            workMode: "ONSITE",
            isIndiaRemote: false,
            eligibleDegrees: ["B.Tech"],
            eligibleBranches: ["CSE"],
            eligibleGradYears: [2026],
            skills: ["Python"],
            contentHash: "a".repeat(64)
          },
          {
            externalId: "expired-item-1",
            slug: `expired-item-job-${Date.now()}`,
            title: "Already Expired Job",
            companyName: "Acme India Test",
            companySlug: testCompanySlug,
            applyUrl: "https://boards.greenhouse.io/acme-india/jobs/expired-1",
            canonicalUrl: "https://boards.greenhouse.io/acme-india/jobs/expired-1",
            location: "Bengaluru, India",
            description: "Should be skipped because deadline is past",
            opportunityType: "INTERNSHIP",
            workMode: "ONSITE",
            isIndiaRemote: false,
            eligibleDegrees: ["B.Tech"],
            eligibleBranches: ["CSE"],
            eligibleGradYears: [2026],
            skills: ["Python"],
            deadlineAt: new Date(Date.now() - 3600_000).toISOString(),
            contentHash: "b".repeat(64)
          }
        ]
      });

    expect(ingestInvalidRes.status).toBe(200);
    expect(ingestInvalidRes.body.data.fetchRun.itemsSkipped).toBe(2);
    expect(ingestInvalidRes.body.data.fetchRun.itemsCreated).toBe(0);

    const expiredRecord = await prisma.job.findUnique({
      where: { id: pastDeadlineJob.id }
    });
    expect(expiredRecord?.status).toBe("EXPIRED");

    // 3. Live stats endpoint returns DB-backed verified counts
    const statsRes = await request(app)
      .get("/api/v1/ingestion/stats")
      .set("X-Ingestion-Token", TEST_TOKEN);
    expect(statsRes.status).toBe(200);
    expect(typeof statsRes.body.data.openVerifiedJobs).toBe("number");
    expect(statsRes.body.data.openVerifiedJobs).toBeGreaterThanOrEqual(1);
    expect(statsRes.body.data.expiredOrClosedJobs).toBeGreaterThanOrEqual(1);
    expect(typeof statsRes.body.data.countsBySource.greenhouse).toBe("number");
  });

  it("rejects wellfound adapter and skips jobs whose URLs belong to disallowed aggregators", async () => {
    const app = createApp();

    const wellfoundSync = await request(app)
      .post("/api/v1/ingestion/sources/sync")
      .set("X-Ingestion-Token", TEST_TOKEN)
      .send({
        sources: [
          {
            name: "Wellfound Disallowed",
            slug: `wellfound-disallowed-${Date.now()}`,
            sourceType: "JOB_BOARD",
            adapterType: "wellfound",
            baseUrl: "https://wellfound.com/jobs",
            companyName: "Wellfound",
            companySlug: `wellfound-${Date.now()}`
          }
        ]
      });
    expect(wellfoundSync.status).toBe(422);

    const disallowedUrls = [
      "https://in.indeed.com/viewjob?jk=111",
      "https://wellfound.com/jobs/222",
      "https://internshala.com/internship/detail/333",
      "https://www.naukri.com/job-listings-444",
      "https://www.glassdoor.co.in/job-listing/555"
    ];

    const ingestDisallowed = await request(app)
      .post("/api/v1/ingestion/ingest")
      .set("X-Ingestion-Token", TEST_TOKEN)
      .send({
        sourceSlug: sourcePrimarySlug,
        status: "COMPLETED",
        isFullSnapshot: false,
        items: disallowedUrls.map((url, idx) => ({
          externalId: `disallowed-${idx}-${Date.now()}`,
          slug: `disallowed-job-${idx}-${Date.now()}`,
          title: "Software Engineer Intern",
          companyName: "Acme India Test",
          companySlug: testCompanySlug,
          applyUrl: url,
          canonicalUrl: url,
          location: "Bengaluru, India",
          description: "Should be rejected by strict source policy",
          opportunityType: "INTERNSHIP",
          workMode: "ONSITE",
          isIndiaRemote: false,
          eligibleDegrees: ["B.Tech"],
          eligibleBranches: ["CSE"],
          eligibleGradYears: [2026],
          skills: ["Python"],
          contentHash: `${idx}`.repeat(64)
        }))
      });

    expect(ingestDisallowed.status).toBe(200);
    expect(ingestDisallowed.body.data.fetchRun.itemsSkipped).toBe(
      disallowedUrls.length
    );
    expect(ingestDisallowed.body.data.fetchRun.itemsCreated).toBe(0);
  });
});

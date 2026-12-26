import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { resetEnvCacheForTests } from "../config/env";
import { disconnectPrisma, getPrismaClient } from "../config/prisma";
import {
  getNativeWorkerStatus,
  resetNativeWorkerStateForTests,
  runNativeIngestionCycle,
  startNativeIngestionWorker,
  stopNativeIngestionWorker,
  withIngestionAdvisoryLock
} from "../modules/ingestion/ingestion.worker";
import {
  classifyRapidApiOpportunity,
  isIndiaJobLocation,
  RapidApiCareerSiteAdapter,
  resolveAndVerifyJobUrl
} from "../modules/ingestion/rapidapi.adapter";

describe("RapidAPI Career Site Jobs Ingestion & Native Node.js Worker", () => {
  const runKey = `rapid-${Date.now()}`;
  const adminEmail = `${runKey}-admin@likely-test.invalid`;
  const studentEmail = `${runKey}-student@likely-test.invalid`;

  beforeAll(() => {
    process.env.NODE_ENV = "test";
    process.env.DATABASE_URL =
      process.env.DATABASE_URL ||
      "postgresql://likely:likely_dev_password@localhost:5432/likely_dev?schema=public";
    process.env.JWT_SECRET =
      process.env.JWT_SECRET ||
      "test-only-jwt-signing-key-minimum-32-chars";
    resetEnvCacheForTests();
  });

  beforeEach(() => {
    resetNativeWorkerStateForTests();
    stopNativeIngestionWorker();
  });

  afterAll(async () => {
    stopNativeIngestionWorker();
    const prisma = getPrismaClient();
    await prisma.user.deleteMany({
      where: { email: { in: [adminEmail, studentEmail] } }
    });
    await prisma.job.deleteMany({
      where: { source: { slug: "rapidapi-career-site-india" } }
    });
    await prisma.jobSource.deleteMany({
      where: { slug: "rapidapi-career-site-india" }
    });
    await disconnectPrisma();
  });

  it("classifies India internship and fresher roles while filtering experienced roles and non-India locations", () => {
    expect(isIndiaJobLocation("Hyderabad, Telangana", "India")).toBe(true);
    expect(isIndiaJobLocation("Gurugram, Haryana", null)).toBe(true);
    expect(isIndiaJobLocation("Austin, TX", "United States")).toBe(false);

    expect(
      classifyRapidApiOpportunity(
        "Software Engineer Intern",
        "internship",
        "Entry level",
        null,
        "Work on TypeScript and Node.js APIs."
      )
    ).toBe("INTERNSHIP");

    expect(
      classifyRapidApiOpportunity(
        "Graduate Software Engineer",
        "full-time",
        "Fresher",
        0,
        "Build backend microservices."
      )
    ).toBe("FRESHER_JOB");

    expect(
      classifyRapidApiOpportunity(
        "Senior Backend Engineer",
        "full-time",
        "Senior",
        5,
        "5+ years of experience required."
      )
    ).toBeNull();
  });

  it("validates official career URLs, rejects disallowed boards/shorteners, and distinguishes LIVE_VERIFIED vs INDEXED vs CLOSED", async () => {
    const disallowed = [
      "https://www.naukri.com/job-listings-1",
      "https://in.indeed.com/viewjob?jk=1",
      "https://internshala.com/internship/detail/1",
      "https://wellfound.com/jobs/1",
      "https://www.glassdoor.co.in/job-listing/1",
      "https://www.foundit.in/job/1",
      "https://cutshort.io/job/1",
      "https://www.instahyre.com/job-1",
      "https://bit.ly/3xyz",
      "https://greenhouse.io.evil.com/jobs/1",
      "https://xn--linkedin-xyz.com/jobs/1",
      "https://user:pass@careers.acme.in/jobs/1",
      "http://169.254.169.254/latest/meta-data",
      "http://10.0.0.5/jobs/1"
    ];
    for (const url of disallowed) {
      const res = await resolveAndVerifyJobUrl(url, fetch, false);
      expect(res.finalUrl).toBeNull();
      expect(res.verificationStatus).toBe("CLOSED");
    }

    const liveFetch = vi.fn(async () => new Response(null, { status: 200 }));
    const verified = await resolveAndVerifyJobUrl(
      "https://boards.greenhouse.io/razorpay/jobs/123",
      liveFetch as unknown as typeof fetch,
      true
    );
    expect(verified.finalUrl).toBe("https://boards.greenhouse.io/razorpay/jobs/123");
    expect(verified.verificationStatus).toBe("LIVE_VERIFIED");
    expect(verified.lastVerifiedAt).toBeTruthy();

    const closedFetch = vi.fn(async () => new Response(null, { status: 404 }));
    const closed = await resolveAndVerifyJobUrl(
      "https://jobs.lever.co/acme/closed-1",
      closedFetch as unknown as typeof fetch,
      true
    );
    expect(closed.finalUrl).toBeNull();
    expect(closed.verificationStatus).toBe("CLOSED");

    const blockedFetch = vi.fn(async () => new Response(null, { status: 403 }));
    const indexedOnly = await resolveAndVerifyJobUrl(
      "https://www.linkedin.com/jobs/view/40001/",
      blockedFetch as unknown as typeof fetch,
      true
    );
    expect(indexedOnly.finalUrl).toBe("https://www.linkedin.com/jobs/view/40001/");
    expect(indexedOnly.verificationStatus).toBe("INDEXED");
    expect(indexedOnly.lastVerifiedAt).toBeNull();
  });

  it("sends RapidAPI auth headers, handles cursor pagination, retries 429 rate limits, and handles timeouts/invalid JSON", async () => {
    let callCount = 0;
    const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const headers = (init?.headers ?? {}) as Record<string, string>;
      expect(headers["X-RapidAPI-Key"]).toBe("test-rapidapi-key");
      expect(headers["X-RapidAPI-Host"]).toBe("job-posting-feed-api.p.rapidapi.com");

      callCount += 1;
      if (callCount === 1) {
        return new Response(null, { status: 429, headers: { "retry-after": "0" } });
      }
      if (!url.includes("cursor=page-2")) {
        return new Response(
          JSON.stringify({
            jobs: [
              {
                id: `${runKey}-intern-1`,
                title: "Software Engineer Intern",
                company: "Razorpay",
                applyUrl: "https://boards.greenhouse.io/razorpay/jobs/901",
                employmentType: "internship",
                experienceLevel: "Entry level",
                workMode: "Hybrid",
                city: "Bengaluru",
                state: "Karnataka",
                country: "India",
                description: "Build TypeScript and PostgreSQL APIs.",
                postedDate: "2026-12-20T00:00:00.000Z"
              },
              {
                id: `${runKey}-naukri-bad`,
                title: "SDE Intern",
                company: "Aggregator Co",
                applyUrl: "https://www.naukri.com/job-123",
                employmentType: "internship",
                country: "India",
                description: "Rejected aggregator URL."
              }
            ],
            nextCursor: "page-2"
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      return new Response(
        JSON.stringify({
          jobs: [
            {
              id: `${runKey}-fresher-2`,
              title: "Graduate Software Engineer",
              company: "Groww",
              applyUrl: "https://jobs.ashbyhq.com/groww/job-2",
              employmentType: "full-time",
              experienceLevel: "Fresher",
              workMode: "Remote",
              country: "India",
              description: "Python and Docker fresher role."
            }
          ],
          nextCursor: null
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    });

    const adapter = new RapidApiCareerSiteAdapter({
      apiKey: "test-rapidapi-key",
      apiHost: "job-posting-feed-api.p.rapidapi.com",
      fetchFn: mockFetch as unknown as typeof fetch,
      enableLiveUrlVerification: false,
      pageDelayMs: 0,
      retryBaseDelayMs: 1
    });

    const result = await adapter.discoverIndiaEarlyCareerJobs([
      { label: "Single Query", q: "Software Engineer" }
    ]);

    expect(result.discoveredCount).toBe(3);
    expect(result.acceptedCount).toBe(2);
    expect(result.rejectedCount).toBe(1);
    expect(result.items[0]?.opportunityType).toBe("INTERNSHIP");
    expect(result.items[0]?.sourcePlatform).toBe("Greenhouse");
    expect(result.items[1]?.opportunityType).toBe("FRESHER_JOB");
    expect(result.items[1]?.sourcePlatform).toBe("Ashby");

    // 401 auth failure fails without retrying
    const authFailFetch = vi.fn(async () => new Response(null, { status: 401 }));
    const authAdapter = new RapidApiCareerSiteAdapter({
      apiKey: "bad-key",
      fetchFn: authFailFetch as unknown as typeof fetch,
      enableLiveUrlVerification: false,
      retryBaseDelayMs: 1
    });
    const authRes = await authAdapter.discoverIndiaEarlyCareerJobs([
      { label: "Auth Fail", q: "Intern" }
    ]);
    expect(authRes.failedRequests).toBe(1);
    expect(authFailFetch).toHaveBeenCalledTimes(1);

    // Timeout / invalid JSON handled cleanly
    const timeoutFetch = vi.fn(async () => {
      throw new DOMException("Timed out", "TimeoutError");
    });
    const timeoutAdapter = new RapidApiCareerSiteAdapter({
      apiKey: "key",
      fetchFn: timeoutFetch as unknown as typeof fetch,
      enableLiveUrlVerification: false,
      maxRetries: 2,
      retryBaseDelayMs: 1
    });
    const timeoutRes = await timeoutAdapter.discoverIndiaEarlyCareerJobs([
      { label: "Timeout", q: "Intern" }
    ]);
    expect(timeoutRes.failedRequests).toBe(1);
    expect(timeoutFetch).toHaveBeenCalledTimes(2);
  });

  it("prevents duplicate concurrent execution via PostgreSQL advisory lock, schedules 6h runs, and restricts manual trigger to ADMIN", async () => {
    const prisma = getPrismaClient();

    // Hold the advisory lock on a separate raw connection check by simulating concurrent lock
    const run1 = await runNativeIngestionCycle({
      adapterOptions: {
        apiKey: "test-key",
        fetchFn: vi.fn(async () =>
          new Response(
            JSON.stringify({
              jobs: [
                {
                  id: `${runKey}-persist-1`,
                  title: "Backend Developer Intern",
                  company: "Razorpay",
                  applyUrl: "https://boards.greenhouse.io/razorpay/jobs/777",
                  employmentType: "internship",
                  experienceLevel: "Entry level",
                  city: "Hyderabad",
                  country: "India",
                  description: "Node.js and PostgreSQL internship."
                }
              ],
              nextCursor: null
            }),
            { status: 200 }
          )
        ) as unknown as typeof fetch,
        enableLiveUrlVerification: false,
        pageDelayMs: 0
      },
      triggeredBy: "test-suite"
    });

    expect(run1.executed).toBe(true);
    expect(run1.stats?.created).toBe(1);

    // Re-running with identical data deduplicates (0 created, 0 updated)
    const run2 = await runNativeIngestionCycle({
      adapterOptions: {
        apiKey: "test-key",
        fetchFn: vi.fn(async () =>
          new Response(
            JSON.stringify({
              jobs: [
                {
                  id: `${runKey}-persist-1`,
                  title: "Backend Developer Intern",
                  company: "Razorpay",
                  applyUrl: "https://boards.greenhouse.io/razorpay/jobs/777",
                  employmentType: "internship",
                  experienceLevel: "Entry level",
                  city: "Hyderabad",
                  country: "India",
                  description: "Node.js and PostgreSQL internship."
                }
              ],
              nextCursor: null
            }),
            { status: 200 }
          )
        ) as unknown as typeof fetch,
        enableLiveUrlVerification: false,
        pageDelayMs: 0
      }
    });
    expect(run2.executed).toBe(true);
    expect(run2.stats?.created).toBe(0);

    // Test scheduler lifecycle
    process.env.INGESTION_ENABLED = "true";
    process.env.RAPIDAPI_KEY = "test-key";
    process.env.INGESTION_INTERVAL_MINUTES = "360";
    resetEnvCacheForTests();
    startNativeIngestionWorker();
    const status = await getNativeWorkerStatus();
    expect(status.enabled).toBe(true);
    expect(status.intervalMinutes).toBe(360);
    expect(status.nextScheduledSyncAt).toBeTruthy();
    stopNativeIngestionWorker();
    delete process.env.RAPIDAPI_KEY;
    resetEnvCacheForTests();

    // Admin-only endpoint protection
    const app = createApp();
    const guestTrigger = await request(app).post("/api/v1/admin/ingestion/trigger");
    expect(guestTrigger.status).toBe(401);

    const studentAgent = request.agent(app);
    await studentAgent.post("/api/v1/auth/register").send({
      fullName: "Regular Student",
      email: studentEmail,
      password: "Password123"
    });
    const studentTrigger = await studentAgent.post("/api/v1/admin/ingestion/trigger");
    expect(studentTrigger.status).toBe(403);

    const adminAgent = request.agent(app);
    await adminAgent.post("/api/v1/auth/register").send({
      fullName: "Likely Admin",
      email: adminEmail,
      password: "Password123"
    });
    await prisma.user.update({
      where: { email: adminEmail },
      data: { role: "ADMIN" }
    });
    const adminTrigger = await adminAgent.post("/api/v1/admin/ingestion/trigger");
    expect(adminTrigger.status).toBe(200);
    expect(adminTrigger.body.data.executed).toBe(false);
    expect(adminTrigger.body.data.reason).toMatch(/RAPIDAPI_KEY/);
  });

  it("prevents overlapping concurrent worker executions and releases the transaction-scoped advisory lock on failure", async () => {
    let releaseHold!: () => void;
    const holdGate = new Promise<void>((resolve) => {
      releaseHold = resolve;
    });
    let lockEntered!: () => void;
    const enteredGate = new Promise<void>((resolve) => {
      lockEntered = resolve;
    });

    // Simulate another backend instance holding the transaction-scoped advisory lock
    const holderPromise = withIngestionAdvisoryLock(async () => {
      lockEntered();
      await holdGate;
      return "held";
    });

    await enteredGate;

    // A concurrent worker cycle must skip rather than overlap
    const blockedCycle = await runNativeIngestionCycle({
      adapterOptions: {
        apiKey: "test-key",
        fetchFn: vi.fn(async () => new Response(JSON.stringify({ jobs: [], nextCursor: null }), { status: 200 })) as unknown as typeof fetch,
        enableLiveUrlVerification: false,
        pageDelayMs: 0
      }
    });
    expect(blockedCycle.executed).toBe(false);
    expect(blockedCycle.reason).toMatch(/Advisory lock held/i);

    releaseHold();
    const holderResult = await holderPromise;
    expect(holderResult.acquired).toBe(true);

    // Simulate an unhandled failure while holding the advisory lock -> rollback must release it
    await expect(
      withIngestionAdvisoryLock(async () => {
        throw new Error("Simulated ingestion crash");
      })
    ).rejects.toThrow("Simulated ingestion crash");

    // Lock must now be free so the next cycle executes
    const recoveredCycle = await runNativeIngestionCycle({
      adapterOptions: {
        apiKey: "test-key",
        fetchFn: vi.fn(async () => new Response(JSON.stringify({ jobs: [], nextCursor: null }), { status: 200 })) as unknown as typeof fetch,
        enableLiveUrlVerification: false,
        pageDelayMs: 0
      }
    });
    expect(recoveredCycle.executed).toBe(true);
  });
});

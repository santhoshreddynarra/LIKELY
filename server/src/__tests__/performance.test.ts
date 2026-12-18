import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { resetEnvCacheForTests } from "../config/env";
import { disconnectPrisma, getPrismaClient } from "../config/prisma";

const runKey = `perf10-${Date.now()}`;
const studentEmail = `${runKey}-perf@likely-test.invalid`;
const sourceSlug = `${runKey}-source`;
const companySlug = `${runKey}-company`;
const jobIds: string[] = [];

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(
    sorted.length - 1,
    Math.ceil((p / 100) * sorted.length) - 1
  );
  return Number(sorted[idx]!.toFixed(2));
}

async function measureConcurrent(
  totalRequests: number,
  concurrency: number,
  fn: () => Promise<number>
): Promise<{
  totalRequests: number;
  failures: number;
  p50Ms: number;
  p95Ms: number;
  maxMs: number;
  rps: number;
}> {
  const latencies: number[] = [];
  let failures = 0;
  let nextIdx = 0;
  const startedSuite = performance.now();

  async function worker(): Promise<void> {
    while (true) {
      const idx = nextIdx;
      nextIdx += 1;
      if (idx >= totalRequests) return;
      const t0 = performance.now();
      const status = await fn();
      latencies.push(performance.now() - t0);
      if (status < 200 || status >= 400) {
        failures += 1;
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  const totalElapsedMs = Math.max(1, performance.now() - startedSuite);
  const sorted = [...latencies].sort((a, b) => a - b);

  return {
    totalRequests,
    failures,
    p50Ms: percentile(sorted, 50),
    p95Ms: percentile(sorted, 95),
    maxMs: Number((sorted[sorted.length - 1] ?? 0).toFixed(2)),
    rps: Number(((totalRequests / totalElapsedMs) * 1000).toFixed(1))
  };
}

beforeAll(async () => {
  process.env.NODE_ENV = "test";
  process.env.DATABASE_URL =
    process.env.DATABASE_URL ||
    "postgresql://likely:likely_dev_password@localhost:5432/likely_dev?schema=public";
  process.env.JWT_SECRET =
    process.env.JWT_SECRET || "test-only-jwt-signing-key-minimum-32-chars";
  resetEnvCacheForTests();

  const prisma = getPrismaClient();
  const source = await prisma.jobSource.create({
    data: {
      name: `${runKey} Perf Source`,
      slug: sourceSlug,
      sourceType: "MANUAL",
      adapterType: "manual",
      baseUrl: "https://example.invalid/perf"
    }
  });
  const company = await prisma.company.create({
    data: {
      name: `${runKey} PerfTech India`,
      slug: companySlug,
      headquarters: "Bengaluru",
      isVerified: true
    }
  });

  for (let i = 0; i < 12; i += 1) {
    const job = await prisma.job.create({
      data: {
        title: `${runKey} Software Intern #${i}`,
        slug: `${runKey}-intern-${i}`,
        companyId: company.id,
        sourceId: source.id,
        externalId: `${runKey}-${i}`,
        canonicalUrl: `https://example.invalid/${runKey}/job/${i}`,
        applyUrl: `https://example.invalid/${runKey}/apply/${i}`,
        opportunityType: "INTERNSHIP",
        workMode: "HYBRID",
        status: "ACTIVE",
        location: "Bengaluru, Karnataka",
        eligibleGradYears: [2027],
        eligibleDegrees: ["B.Tech"],
        eligibleBranches: ["CSE", "IT"],
        description: "TypeScript and PostgreSQL internship.",
        postedAt: new Date(),
        skills: {
          create: [
            { name: "TypeScript", normalizedName: "typescript", isRequired: true }
          ]
        }
      }
    });
    jobIds.push(job.id);
  }
});

afterAll(async () => {
  const prisma = getPrismaClient();
  await prisma.user.deleteMany({ where: { email: studentEmail } });
  await prisma.job.deleteMany({ where: { id: { in: jobIds } } });
  await prisma.jobSource.deleteMany({ where: { slug: sourceSlug } });
  await prisma.company.deleteMany({ where: { slug: companySlug } });
  await disconnectPrisma();
});

describe("Phase 10 API Concurrency & Latency Performance Benchmarks", () => {
  const app = createApp();

  it("handles concurrent read/match/application workloads within beta P95 latency thresholds with zero errors", async () => {
    const agent = request.agent(app);
    await agent.post("/api/v1/auth/register").send({
      fullName: "Perf Student",
      email: studentEmail,
      password: "Password123"
    });
    await agent.patch("/api/v1/profile").send({
      degree: "B.Tech",
      branch: "CSE",
      graduationYear: 2027,
      skills: ["TypeScript", "Node.js"],
      onboardingCompleted: true
    });

    const healthMetrics = await measureConcurrent(40, 8, async () => {
      const r = await request(app).get("/api/health");
      return r.status;
    });

    const jobsMetrics = await measureConcurrent(40, 8, async () => {
      const r = await agent.get("/api/v1/jobs?limit=12&opportunityType=INTERNSHIP");
      return r.status;
    });

    const matchMetrics = await measureConcurrent(24, 4, async () => {
      const r = await agent.get("/api/v1/matches/recommended?limit=12");
      return r.status;
    });

    const appsMetrics = await measureConcurrent(30, 6, async () => {
      const r = await agent.get("/api/v1/applications");
      return r.status;
    });

    console.info(
      "[Phase10 Benchmark]",
      JSON.stringify({
        healthMetrics,
        jobsMetrics,
        matchMetrics,
        appsMetrics
      })
    );

    expect(healthMetrics.failures).toBe(0);
    expect(jobsMetrics.failures).toBe(0);
    expect(matchMetrics.failures).toBe(0);
    expect(appsMetrics.failures).toBe(0);

    expect(healthMetrics.p95Ms).toBeLessThan(1000);
    expect(jobsMetrics.p95Ms).toBeLessThan(1200);
    expect(matchMetrics.p95Ms).toBeLessThan(2000);
    expect(appsMetrics.p95Ms).toBeLessThan(1200);
  }, 30000);
});

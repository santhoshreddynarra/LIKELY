import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { resetEnvCacheForTests } from "../config/env";
import { disconnectPrisma, getPrismaClient } from "../config/prisma";

const runKey = `disc-${Date.now()}`;
const sourceSlug = `${runKey}-source`;
const companyAlphaSlug = `${runKey}-alpha`;
const companyBetaSlug = `${runKey}-beta`;
const testEmail = `${runKey}-student@likely-test.invalid`;

let createdJobIds: string[] = [];

beforeAll(async () => {
  process.env.NODE_ENV = "test";
  process.env.DATABASE_URL =
    process.env.DATABASE_URL ||
    "postgresql://likely:likely_dev_password@localhost:5432/likely_dev?schema=public";
  process.env.JWT_SECRET =
    process.env.JWT_SECRET ||
    "test-only-jwt-signing-key-minimum-32-chars";
  resetEnvCacheForTests();

  const prisma = getPrismaClient();

  const source = await prisma.jobSource.create({
    data: {
      name: "Discovery Test Source",
      slug: sourceSlug,
      sourceType: "MANUAL",
      adapterType: "manual",
      baseUrl: "https://example.invalid/discovery"
    }
  });

  const companyAlpha = await prisma.company.create({
    data: {
      name: "AlphaPay India",
      slug: companyAlphaSlug,
      headquarters: "Bengaluru, India",
      isVerified: true
    }
  });

  const companyBeta = await prisma.company.create({
    data: {
      name: "BetaCloud Systems",
      slug: companyBetaSlug,
      headquarters: "Hyderabad, India",
      isVerified: true
    }
  });

  const now = Date.now();
  const daysAgo = (d: number) => new Date(now - d * 24 * 60 * 60 * 1000);

  const job1 = await prisma.job.create({
    data: {
      title: "Backend Python Intern",
      slug: `${runKey}-backend-python-intern`,
      companyId: companyAlpha.id,
      sourceId: source.id,
      externalId: `${runKey}-1`,
      canonicalUrl: `https://example.invalid/${runKey}/1`,
      applyUrl: `https://example.invalid/apply/${runKey}/1`,
      opportunityType: "INTERNSHIP",
      workMode: "HYBRID",
      status: "ACTIVE",
      location: "Bengaluru, Karnataka",
      stipendMin: 45000,
      stipendMax: 55000,
      eligibleBranches: ["CSE", "IT"],
      eligibleDegrees: ["B.Tech", "M.Tech"],
      eligibleGradYears: [2027],
      description: "Build scalable APIs and telemetry pipelines.",
      postedAt: daysAgo(1),
      skills: {
        create: [
          { name: "Python", normalizedName: "python" },
          { name: "PostgreSQL", normalizedName: "postgresql" }
        ]
      }
    }
  });

  const job2 = await prisma.job.create({
    data: {
      title: "Frontend React Intern",
      slug: `${runKey}-frontend-react-intern`,
      companyId: companyBeta.id,
      sourceId: source.id,
      externalId: `${runKey}-2`,
      canonicalUrl: `https://example.invalid/${runKey}/2`,
      applyUrl: `https://example.invalid/apply/${runKey}/2`,
      opportunityType: "INTERNSHIP",
      workMode: "REMOTE",
      status: "ACTIVE",
      location: "Remote (India)",
      isIndiaRemote: true,
      stipendMin: 25000,
      stipendMax: 30000,
      eligibleBranches: ["CSE", "ECE"],
      eligibleDegrees: ["B.Tech", "BCA"],
      eligibleGradYears: [2026, 2027],
      description: "Craft accessible web dashboards.",
      postedAt: daysAgo(5),
      skills: {
        create: [
          { name: "React", normalizedName: "react" },
          { name: "TypeScript", normalizedName: "typescript" }
        ]
      }
    }
  });

  const job3 = await prisma.job.create({
    data: {
      title: "Graduate Software Engineer (Fresher)",
      slug: `${runKey}-grad-sde-fresher`,
      companyId: companyAlpha.id,
      sourceId: source.id,
      externalId: `${runKey}-3`,
      canonicalUrl: `https://example.invalid/${runKey}/3`,
      applyUrl: `https://example.invalid/apply/${runKey}/3`,
      opportunityType: "FRESHER_JOB",
      workMode: "ONSITE",
      status: "ACTIVE",
      location: "Hyderabad, Telangana",
      ctcMinLpa: 11,
      ctcMaxLpa: 14,
      eligibleBranches: ["ALL"],
      eligibleDegrees: ["B.Tech", "MCA"],
      eligibleGradYears: [2026],
      description: "Core distributed services role; Python helpful.",
      postedAt: daysAgo(20),
      skills: {
        create: [{ name: "Java", normalizedName: "java" }]
      }
    }
  });

  // Role with unknown stipend, unknown grad years, unknown posted date
  const job4 = await prisma.job.create({
    data: {
      title: "Campus Analyst Trainee",
      slug: `${runKey}-campus-analyst`,
      companyId: companyBeta.id,
      sourceId: source.id,
      externalId: `${runKey}-4`,
      canonicalUrl: `https://example.invalid/${runKey}/4`,
      applyUrl: `https://example.invalid/apply/${runKey}/4`,
      opportunityType: "INTERNSHIP",
      workMode: "ONSITE",
      status: "ACTIVE",
      location: "Pune, Maharashtra",
      eligibleBranches: [],
      eligibleDegrees: [],
      eligibleGradYears: [],
      description: "Analyze merchant funnels.",
      postedAt: null,
      skills: {
        create: [{ name: "SQL", normalizedName: "sql" }]
      }
    }
  });

  createdJobIds = [job1.id, job2.id, job3.id, job4.id];
});

afterAll(async () => {
  const prisma = getPrismaClient();
  await prisma.user.deleteMany({ where: { email: testEmail } });
  await prisma.job.deleteMany({ where: { id: { in: createdJobIds } } });
  await prisma.jobSource.deleteMany({ where: { slug: sourceSlug } });
  await prisma.company.deleteMany({
    where: { slug: { in: [companyAlphaSlug, companyBetaSlug] } }
  });
  await disconnectPrisma();
});

describe("Phase 4 Job Discovery & Saved Jobs Integration", () => {
  const app = createApp({
    healthDeps: {
      checkDatabase: async () => ({ status: "up", latencyMs: 1 }),
      checkRedis: async () => ({ status: "not_configured" })
    }
  });

  const createAuthedAgent = async (suffix: string) => {
    const agent = request.agent(app);
    await agent.post("/api/v1/auth/register").send({
      fullName: `Discovery Student ${suffix}`,
      email: `${runKey}-${suffix}@likely-test.invalid`,
      password: "Password123"
    });
    return agent;
  };

  it("rejects unauthenticated requests to /api/v1/jobs and /api/v1/jobs/:identifier with 401", async () => {
    const listRes = await request(app).get(`/api/v1/jobs?sourceSlug=${sourceSlug}`);
    expect(listRes.status).toBe(401);
    expect(listRes.body.error.code).toBe("AUTH_REQUIRED");

    const detailRes = await request(app).get(
      `/api/v1/jobs/${runKey}-campus-analyst`
    );
    expect(detailRes.status).toBe(401);
    expect(detailRes.body.error.code).toBe("AUTH_REQUIRED");
  });

  it("filters jobs by search, type, workMode, gradYear, degree, branch, location, skills, stipend, and recency", async () => {
    const agent = await createAuthedAgent("filters");
    const base = `/api/v1/jobs?sourceSlug=${sourceSlug}`;

    // Search by company name
    const byCompany = await agent.get(`${base}&search=BetaCloud`);
    expect(byCompany.status).toBe(200);
    expect(byCompany.body.data).toHaveLength(2);

    // Filter by degree + branch + gradYear + workMode
    const complexFilter = await agent.get(
      `${base}&opportunityType=INTERNSHIP&workMode=HYBRID&gradYear=2027&degree=B.Tech&branch=CSE`
    );
    expect(complexFilter.status).toBe(200);
    expect(complexFilter.body.data).toHaveLength(1);
    expect(complexFilter.body.data[0].slug).toBe(`${runKey}-backend-python-intern`);

    // Filter by branch=ECE matches both explicit ECE and ALL
    const branchAll = await agent.get(`${base}&branch=ECE`);
    expect(branchAll.body.data.map((j: { slug: string }) => j.slug)).toEqual(
      expect.arrayContaining([
        `${runKey}-frontend-react-intern`,
        `${runKey}-grad-sde-fresher`
      ])
    );

    // Filter by required skills
    const skillFilter = await agent.get(
      `${base}&skills=Python,PostgreSQL`
    );
    expect(skillFilter.body.data).toHaveLength(1);
    expect(skillFilter.body.data[0].title).toBe("Backend Python Intern");

    // Filter by minStipendInr
    const highStipend = await agent.get(`${base}&minStipendInr=40000`);
    expect(highStipend.body.data).toHaveLength(1);
    expect(highStipend.body.data[0].stipendMin).toBe(45000);

    // Filter by hasCompensation=true excludes job4 (unknown compensation)
    const withComp = await agent.get(`${base}&hasCompensation=true`);
    expect(withComp.body.data).toHaveLength(3);

    // Filter by postedWithinDays=7 excludes job3 (20 days ago)
    const recent7 = await agent.get(`${base}&postedWithinDays=7`);
    expect(
      recent7.body.data.some(
        (j: { slug: string }) => j.slug === `${runKey}-grad-sde-fresher`
      )
    ).toBe(false);

    // Pagination
    const page1 = await agent.get(`${base}&limit=2&page=1&sort=recent`);
    expect(page1.body.data).toHaveLength(2);
    expect(page1.body.meta).toEqual({
      page: 1,
      limit: 2,
      total: 4,
      totalPages: 2
    });
    expect(page1.body.data[0].slug).toBe(`${runKey}-backend-python-intern`);

    const page2 = await agent.get(`${base}&limit=2&page=2&sort=recent`);
    expect(page2.body.data).toHaveLength(2);
  });

  it("sorts by relevance when searching and hydrates job detail route", async () => {
    const agent = await createAuthedAgent("relevance");
    const base = `/api/v1/jobs?sourceSlug=${sourceSlug}`;

    // "Python" appears in title of job1 (+40) vs only description of job3 (+10)
    const relRes = await agent.get(
      `${base}&search=Python&sort=relevance`
    );
    expect(relRes.status).toBe(200);
    expect(relRes.body.data[0].slug).toBe(`${runKey}-backend-python-intern`);

    const detailRes = await agent.get(
      `/api/v1/jobs/${runKey}-campus-analyst`
    );
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.title).toBe("Campus Analyst Trainee");
    expect(detailRes.body.data.stipendMin).toBeNull();
    expect(detailRes.body.data.eligibleGradYears).toEqual([]);
    expect(detailRes.body.data.postedAt).toBeNull();
  });

  it("supports authenticated save/unsave jobs, savedOnly filter, and personalized relevance", async () => {
    // Unauthenticated saved-jobs requests rejected
    const unauthSave = await request(app).post(
      `/api/v1/saved-jobs/${createdJobIds[0]}`
    );
    expect(unauthSave.status).toBe(401);

    const agent = request.agent(app);
    await agent.post("/api/v1/auth/register").send({
      fullName: "Discovery Student",
      email: testEmail,
      password: "Password123"
    });

    await agent.patch("/api/v1/profile").send({
      collegeName: "NIT Warangal",
      degree: "B.Tech",
      branch: "CSE",
      graduationYear: 2027,
      skills: ["React", "TypeScript"],
      preferredTypes: ["INTERNSHIP"],
      preferredWorkModes: ["REMOTE"],
      onboardingCompleted: true
    });

    // Save Frontend React Intern
    const saveRes = await agent.post(`/api/v1/saved-jobs/${createdJobIds[1]}`);
    expect(saveRes.status).toBe(200);
    expect(saveRes.body.data.saved).toBe(true);

    // List saved jobs
    const listSaved = await agent.get("/api/v1/saved-jobs");
    expect(listSaved.status).toBe(200);
    expect(listSaved.body.data).toHaveLength(1);
    expect(listSaved.body.data[0].job.isSaved).toBe(true);

    // savedOnly filter on /jobs
    const savedOnlyRes = await agent.get(
      `/api/v1/jobs?sourceSlug=${sourceSlug}&savedOnly=true`
    );
    expect(savedOnlyRes.status).toBe(200);
    expect(savedOnlyRes.body.data).toHaveLength(1);
    expect(savedOnlyRes.body.data[0].id).toBe(createdJobIds[1]);
    expect(savedOnlyRes.body.data[0].isSaved).toBe(true);

    // Personalized relevance puts React/TypeScript Remote 2027 CSE Internship first
    const personalizedRes = await agent.get(
      `/api/v1/jobs?sourceSlug=${sourceSlug}&sort=relevance`
    );
    expect(personalizedRes.status).toBe(200);
    expect(personalizedRes.body.data[0].id).toBe(createdJobIds[1]);

    // Unsave
    const unsaveRes = await agent.delete(
      `/api/v1/saved-jobs/${createdJobIds[1]}`
    );
    expect(unsaveRes.status).toBe(200);
    expect(unsaveRes.body.data.saved).toBe(false);

    const detailAfterUnsave = await agent.get(
      `/api/v1/jobs/${createdJobIds[1]}`
    );
    expect(detailAfterUnsave.body.data.isSaved).toBe(false);
  });

  it("sanitizes example.invalid links and exposes applicationUrl, sourceUrl, and sourcePlatform", async () => {
    const agent = await createAuthedAgent("sanitizer");
    const prisma = getPrismaClient();
    const listRes = await agent.get(`/api/v1/jobs?sourceSlug=${sourceSlug}`);
    expect(listRes.status).toBe(200);
    // Legacy example.invalid URLs stored on test jobs must be stripped by serializer
    for (const item of listRes.body.data as Array<{
      applyUrl: string;
      applicationUrl: string | null;
      sourceUrl: string | null;
    }>) {
      expect(item.applyUrl).toBe("");
      expect(item.applicationUrl).toBeNull();
      expect(item.sourceUrl).toBeNull();
    }

    const updated = await prisma.job.update({
      where: { id: createdJobIds[0] },
      data: {
        applicationUrl: "https://boards.greenhouse.io/alphafin/jobs/9001",
        sourceUrl: "https://www.linkedin.com/jobs/view/9001",
        sourcePlatform: "Greenhouse"
      }
    });
    expect(updated.applicationUrl).toBe(
      "https://boards.greenhouse.io/alphafin/jobs/9001"
    );

    const detailRes = await agent.get(`/api/v1/jobs/${createdJobIds[0]}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.applyUrl).toBe(
      "https://boards.greenhouse.io/alphafin/jobs/9001"
    );
    expect(detailRes.body.data.applicationUrl).toBe(
      "https://boards.greenhouse.io/alphafin/jobs/9001"
    );
    expect(detailRes.body.data.sourceUrl).toBe(
      "https://www.linkedin.com/jobs/view/9001"
    );
    expect(detailRes.body.data.sourcePlatform).toBe("Greenhouse");
  });
});

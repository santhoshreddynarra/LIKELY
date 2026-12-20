import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { resetEnvCacheForTests } from "../config/env";
import { disconnectPrisma, getPrismaClient } from "../config/prisma";

const TEST_INGEST_TOKEN = "test-only-match-ingestion-token-1234";
const runKey = `match-${Date.now()}`;
const sourceSlug = `${runKey}-source`;
const companySlug = `${runKey}-company`;
const testEmail = `${runKey}-student@likely-test.invalid`;

let storageTmpDir = "";
let jobIds: string[] = [];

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

beforeAll(async () => {
  storageTmpDir = await fs.mkdtemp(
    path.join(os.tmpdir(), "likely-match-resumes-test-")
  );
  process.env.NODE_ENV = "test";
  process.env.DATABASE_URL =
    process.env.DATABASE_URL ||
    "postgresql://likely:likely_dev_password@localhost:5432/likely_dev?schema=public";
  process.env.JWT_SECRET =
    process.env.JWT_SECRET || "test-only-jwt-signing-key-minimum-32-chars";
  process.env.INGESTION_API_KEY = TEST_INGEST_TOKEN;
  process.env.STORAGE_PROVIDER = "local";
  process.env.STORAGE_LOCAL_ROOT = storageTmpDir;
  resetEnvCacheForTests();

  const prisma = getPrismaClient();

  const source = await prisma.jobSource.create({
    data: {
      name: "Match Test Source",
      slug: sourceSlug,
      sourceType: "MANUAL",
      adapterType: "manual",
      baseUrl: "https://example.invalid/match-source"
    }
  });

  const company = await prisma.company.create({
    data: {
      name: "MatchPay India",
      slug: companySlug,
      headquarters: "Bengaluru, Karnataka",
      isVerified: true
    }
  });

  // 1. Eligible strong-fit job
  const jEligible = await prisma.job.create({
    data: {
      title: "Backend Node.js Intern",
      slug: `${runKey}-backend-node`,
      companyId: company.id,
      sourceId: source.id,
      externalId: `${runKey}-ext-1`,
      canonicalUrl: `https://boards.greenhouse.io/matchpay/${runKey}/1`,
      applyUrl: `https://boards.greenhouse.io/matchpay/apply/${runKey}/1`,
      opportunityType: "INTERNSHIP",
      workMode: "HYBRID",
      status: "ACTIVE",
      location: "Bengaluru, Karnataka",
      minCgpa: 7.5,
      maxActiveBacklogs: 0,
      eligibleBranches: ["CSE", "IT"],
      eligibleDegrees: ["B.Tech"],
      eligibleGradYears: [2027],
      description:
        "Build scalable REST APIs in TypeScript, Node.js, and PostgreSQL.",
      postedAt: new Date(),
      skills: {
        create: [
          { name: "TypeScript", normalizedName: "typescript", isRequired: true },
          { name: "Node.js", normalizedName: "nodejs", isRequired: true },
          { name: "Docker", normalizedName: "docker", isRequired: false }
        ]
      }
    }
  });

  // 2. Ineligible job (wrong batch + minCgpa higher)
  const jIneligible = await prisma.job.create({
    data: {
      title: "Graduate Platform Engineer (2025 Batch)",
      slug: `${runKey}-ineligible-batch`,
      companyId: company.id,
      sourceId: source.id,
      externalId: `${runKey}-ext-2`,
      canonicalUrl: `https://boards.greenhouse.io/matchpay/${runKey}/2`,
      applyUrl: `https://boards.greenhouse.io/matchpay/apply/${runKey}/2`,
      opportunityType: "FRESHER_JOB",
      workMode: "ONSITE",
      status: "ACTIVE",
      location: "Mumbai, Maharashtra",
      minCgpa: 8.8,
      maxActiveBacklogs: 0,
      eligibleBranches: ["CSE"],
      eligibleDegrees: ["B.Tech"],
      eligibleGradYears: [2025],
      description: "Full-time TypeScript & backend microservices engineer.",
      postedAt: new Date(),
      skills: {
        create: [
          { name: "TypeScript", normalizedName: "typescript", isRequired: true }
        ]
      }
    }
  });

  // 3. Unknown criteria job
  const jUnknown = await prisma.job.create({
    data: {
      title: "Product Engineering Trainee",
      slug: `${runKey}-unknown-criteria`,
      companyId: company.id,
      sourceId: source.id,
      externalId: `${runKey}-ext-3`,
      canonicalUrl: `https://boards.greenhouse.io/matchpay/${runKey}/3`,
      applyUrl: `https://boards.greenhouse.io/matchpay/apply/${runKey}/3`,
      opportunityType: "INTERNSHIP",
      workMode: "REMOTE",
      status: "ACTIVE",
      location: "Remote (India)",
      isIndiaRemote: true,
      eligibleBranches: [],
      eligibleDegrees: [],
      eligibleGradYears: [],
      description: "General product engineering work.",
      postedAt: new Date()
    }
  });

  jobIds = [jEligible.id, jIneligible.id, jUnknown.id];
});

afterAll(async () => {
  const prisma = getPrismaClient();
  await prisma.user.deleteMany({ where: { email: testEmail } });
  await prisma.job.deleteMany({ where: { id: { in: jobIds } } });
  await prisma.jobSource.deleteMany({ where: { slug: sourceSlug } });
  await prisma.company.deleteMany({ where: { slug: companySlug } });
  await disconnectPrisma();
  await fs.rm(storageTmpDir, { recursive: true, force: true });
});

describe("Phase 6 Intelligent Matching API & Cache Integration", () => {
  const app = createApp({
    healthDeps: {
      checkDatabase: async () => ({ status: "up", latencyMs: 1 }),
      checkRedis: async () => ({ status: "not_configured" })
    }
  });

  it("requires authentication on /matches endpoints and omits match for guest /jobs requests", async () => {
    const unauthRec = await request(app).get("/api/v1/matches/recommended");
    expect(unauthRec.status).toBe(401);

    const guestJobs = await request(app).get(`/api/v1/jobs?sourceSlug=${sourceSlug}`);
    expect(guestJobs.status).toBe(200);
    expect(guestJobs.body.data[0].match).toBeUndefined();
  });

  it("caches matches in PostgreSQL and recalculates when profile, resume, or job changes", async () => {
    const agent = request.agent(app);

    await agent.post("/api/v1/auth/register").send({
      fullName: "Match Student",
      email: testEmail,
      password: "Password123"
    });

    await agent.patch("/api/v1/profile").send({
      collegeName: "NIT Surathkal",
      degree: "B.Tech",
      branch: "CSE",
      graduationYear: 2027,
      cgpa: 8.2,
      activeBacklogs: 0,
      city: "Bengaluru",
      skills: ["TypeScript"],
      preferredRoles: ["Backend Engineer"],
      preferredTypes: ["INTERNSHIP"],
      preferredWorkModes: ["HYBRID", "REMOTE"],
      preferredLocations: ["Bengaluru"],
      onboardingCompleted: true
    });

    // 1. First recommended fetch computes & stores JobMatch cache
    const firstRec = await agent.get(
      "/api/v1/matches/recommended?limit=20&includeIneligible=false"
    );
    expect(firstRec.status).toBe(200);
    const firstSummary = firstRec.body.data.summary;
    expect(firstSummary.recalculated).toBeGreaterThanOrEqual(3);
    expect(firstSummary.ineligibleCount).toBeGreaterThanOrEqual(1);

    const matchedEligible = firstRec.body.data.jobs.find(
      (j: { id: string }) => j.id === jobIds[0]
    );
    expect(matchedEligible).toBeDefined();
    expect(matchedEligible.match.eligibilityStatus).toBe("ELIGIBLE");
    expect(matchedEligible.match.missingRequiredSkills).toEqual(["Node.js"]);
    expect(matchedEligible.match.preferredSkills).toEqual(["Docker"]);
    expect(matchedEligible.match.isCached).toBe(false);
    const firstComputedAt = matchedEligible.match.computedAt;

    // Ineligible batch-2025 job excluded by default, present when includeIneligible=true
    expect(
      firstRec.body.data.jobs.some((j: { id: string }) => j.id === jobIds[1])
    ).toBe(false);

    const withIneligible = await agent.get(
      "/api/v1/matches/recommended?limit=50&includeIneligible=true"
    );
    const flaggedIneligible = withIneligible.body.data.jobs.find(
      (j: { id: string }) => j.id === jobIds[1]
    );
    expect(flaggedIneligible.match.eligibilityStatus).toBe("INELIGIBLE");

    // 2. Single-job match route serves from PostgreSQL cache (same computedAt)
    const cachedDetail = await agent.get(
      `/api/v1/matches/jobs/${runKey}-backend-node`
    );
    expect(cachedDetail.status).toBe(200);
    expect(cachedDetail.body.data.match.isCached).toBe(true);
    expect(cachedDetail.body.data.match.computedAt).toBe(firstComputedAt);

    // Authenticated GET /api/v1/jobs/:identifier also attaches match
    const authedJobDetail = await agent.get(`/api/v1/jobs/${runKey}-backend-node`);
    expect(authedJobDetail.body.data.match.isCached).toBe(true);
    expect(authedJobDetail.body.data.match.eligibilityStatus).toBe("ELIGIBLE");

    // 3. Profile update (CGPA drops below 7.5) triggers automatic match recalculation
    await agent.patch("/api/v1/profile").send({ cgpa: 6.9 });

    const afterProfileChange = await agent.get(
      `/api/v1/matches/jobs/${runKey}-backend-node`
    );
    expect(afterProfileChange.body.data.match.eligibilityStatus).toBe("INELIGIBLE");
    expect(afterProfileChange.body.data.match.computedAt).not.toBe(firstComputedAt);

    // Restore CGPA back to 8.2
    await agent.patch("/api/v1/profile").send({ cgpa: 8.2 });

    // 4. Resume upload adding "Node.js" and "Docker" recalculates score higher
    const pdfBuf = buildMinimalPdfBuffer([
      "Match Student",
      "B.Tech CSE NIT Surathkal Graduate 2027 CGPA: 8.2",
      "SKILLS",
      "TypeScript, Node.js, Docker, PostgreSQL"
    ]);
    const uploadRes = await agent
      .post("/api/v1/resumes")
      .field("title", "Backend Fullstack Resume")
      .field("isPrimary", "true")
      .attach("file", pdfBuf, {
        filename: "match_resume.pdf",
        contentType: "application/pdf"
      });
    expect(uploadRes.status).toBe(201);

    const afterResumeUpload = await agent.get(
      `/api/v1/matches/jobs/${runKey}-backend-node`
    );
    expect(afterResumeUpload.body.data.match.eligibilityStatus).toBe("ELIGIBLE");
    expect(afterResumeUpload.body.data.match.missingRequiredSkills).toEqual([]);
    expect(afterResumeUpload.body.data.match.matchedSkills).toEqual(
      expect.arrayContaining(["TypeScript", "Node.js", "Docker"])
    );
    expect(afterResumeUpload.body.data.match.overallScore).toBeGreaterThan(
      matchedEligible.match.overallScore
    );

    // 5. Job update via ingestion (minCgpa raised to 9.0) triggers match recalculation
    const ingestRes = await request(app)
      .post("/api/v1/ingestion/ingest")
      .set("X-Ingestion-Token", TEST_INGEST_TOKEN)
      .send({
        sourceSlug,
        status: "COMPLETED",
        isFullSnapshot: false,
        items: [
          {
            externalId: `${runKey}-ext-1`,
            slug: `${runKey}-backend-node`,
            title: "Backend Node.js Intern",
            companyName: "MatchPay India",
            companySlug,
            canonicalUrl: `https://boards.greenhouse.io/matchpay/${runKey}/1`,
            applyUrl: `https://boards.greenhouse.io/matchpay/apply/${runKey}/1`,
            opportunityType: "INTERNSHIP",
            workMode: "HYBRID",
            location: "Bengaluru, Karnataka",
            minCgpa: 9.0,
            maxActiveBacklogs: 0,
            eligibleBranches: ["CSE", "IT"],
            eligibleDegrees: ["B.Tech"],
            eligibleGradYears: [2027],
            skills: ["TypeScript", "Node.js", "Docker"],
            description:
              "Build scalable REST APIs in TypeScript, Node.js, and PostgreSQL.",
            eligibilityNotes: "Minimum 9.0 CGPA required."
          }
        ]
      });
    expect(ingestRes.status).toBe(200);

    const afterJobChange = await agent.get(
      `/api/v1/matches/jobs/${runKey}-backend-node`
    );
    expect(afterJobChange.body.data.match.eligibilityStatus).toBe("INELIGIBLE");

    // 6. Explicit POST /api/v1/matches/recalculate succeeds cleanly
    const forceRecalc = await agent
      .post("/api/v1/matches/recalculate")
      .send({});
    expect(forceRecalc.status).toBe(200);
    expect(forceRecalc.body.data.recalculatedCount).toBeGreaterThanOrEqual(3);
  });
});

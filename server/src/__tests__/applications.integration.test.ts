import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { resetEnvCacheForTests } from "../config/env";
import { disconnectPrisma, getPrismaClient } from "../config/prisma";

const runKey = `app8-${Date.now()}`;
const ownerEmail = `${runKey}-owner@likely-test.invalid`;
const intruderEmail = `${runKey}-intruder@likely-test.invalid`;
const sourceSlug = `${runKey}-source`;
const companySlug = `${runKey}-company`;

let createdJobId = "";
let mlResumeId = "";
let backendResumeId = "";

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
      name: "App Test Source",
      slug: sourceSlug,
      sourceType: "MANUAL",
      adapterType: "manual",
      baseUrl: "https://example.invalid/app-source"
    }
  });

  const company = await prisma.company.create({
    data: {
      name: "AssistPay India",
      slug: companySlug,
      headquarters: "Bengaluru, Karnataka",
      isVerified: true
    }
  });

  const job = await prisma.job.create({
    data: {
      title: "Backend Node.js Intern",
      slug: `${runKey}-backend-intern`,
      companyId: company.id,
      sourceId: source.id,
      externalId: `${runKey}-ext-1`,
      canonicalUrl: `https://example.invalid/${runKey}/job`,
      applyUrl: `https://example.invalid/apply/${runKey}/job`,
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
        "Work on Node.js, TypeScript, and PostgreSQL REST services.",
      postedAt: new Date(),
      skills: {
        create: [
          { name: "TypeScript", normalizedName: "typescript", isRequired: true },
          { name: "Node.js", normalizedName: "nodejs", isRequired: true },
          { name: "PostgreSQL", normalizedName: "postgresql", isRequired: true }
        ]
      }
    }
  });
  createdJobId = job.id;
});

afterAll(async () => {
  const prisma = getPrismaClient();
  await prisma.user.deleteMany({
    where: { email: { in: [ownerEmail, intruderEmail] } }
  });
  await prisma.job.deleteMany({ where: { id: createdJobId } });
  await prisma.jobSource.deleteMany({ where: { slug: sourceSlug } });
  await prisma.company.deleteMany({ where: { slug: companySlug } });
  await disconnectPrisma();
});

describe("Phase 8 Assisted Applications, Draft Editing, Status Tracking & Ownership Isolation", () => {
  const app = createApp({
    healthDeps: {
      checkDatabase: async () => ({ status: "up", latencyMs: 1 }),
      checkRedis: async () => ({ status: "not_configured" })
    }
  });

  it("prepares workspace with best resume, enforces approval before Applied, tracks all 8 statuses + history, and blocks unauthorized access", async () => {
    // 1. Unauthenticated requests rejected
    const unauth = await request(app).get("/api/v1/applications");
    expect(unauth.status).toBe(401);

    const ownerAgent = request.agent(app);
    const regOwner = await ownerAgent.post("/api/v1/auth/register").send({
      fullName: "Meera Krishnan",
      email: ownerEmail,
      password: "Password123"
    });
    const ownerId = regOwner.body.data.user.id as string;

    await ownerAgent.patch("/api/v1/profile").send({
      collegeName: "NIT Surathkal",
      degree: "B.Tech",
      branch: "CSE",
      graduationYear: 2027,
      cgpa: 8.7,
      activeBacklogs: 0,
      city: "Bengaluru",
      skills: ["Python"],
      githubUrl: "https://github.com/meera-test",
      onboardingCompleted: true
    });

    // Seed 2 resume versions directly (primary ML resume vs non-primary Backend resume)
    const prisma = getPrismaClient();
    const mlRes = await prisma.resume.create({
      data: {
        userId: ownerId,
        title: "ML Primary CV",
        fileName: "ml.pdf",
        fileUrl: "private://local/ml.pdf",
        storageKey: `resumes/${ownerId}/ml.pdf`,
        mimeType: "application/pdf",
        fileSizeBytes: 1200,
        parseStatus: "COMPLETED",
        parsedSkills: ["PyTorch", "Pandas"],
        isPrimary: true,
        isReviewed: true,
        parsedData: {
          name: "Meera Krishnan",
          education: [],
          graduationYear: 2027,
          skills: ["PyTorch", "Pandas"],
          experience: [],
          projects: [{ title: "Vision Classifier", technologies: ["PyTorch"], description: "CNN pipeline" }],
          technologies: ["PyTorch"],
          warnings: []
        }
      }
    });
    mlResumeId = mlRes.id;

    const beRes = await prisma.resume.create({
      data: {
        userId: ownerId,
        title: "Backend Node.js CV",
        fileName: "backend.pdf",
        fileUrl: "private://local/backend.pdf",
        storageKey: `resumes/${ownerId}/backend.pdf`,
        mimeType: "application/pdf",
        fileSizeBytes: 1400,
        parseStatus: "COMPLETED",
        parsedSkills: ["TypeScript", "Node.js", "PostgreSQL"],
        isPrimary: false,
        isReviewed: true,
        parsedData: {
          name: "Meera Krishnan",
          education: [
            {
              institution: "NIT Surathkal",
              degree: "B.Tech",
              branch: "CSE",
              graduationYear: 2027,
              cgpa: 8.7
            }
          ],
          graduationYear: 2027,
          skills: ["TypeScript", "Node.js", "PostgreSQL"],
          experience: [],
          projects: [
            {
              title: "Distributed Ledger API",
              technologies: ["TypeScript", "Node.js", "PostgreSQL"],
              description: "Built RESTful payment reconciliation services"
            }
          ],
          technologies: ["Express", "PostgreSQL"],
          warnings: []
        }
      }
    });
    backendResumeId = beRes.id;

    // 2. Prepare assisted application -> auto-selects Backend Node.js CV over ML Primary CV
    const prepRes = await ownerAgent
      .post("/api/v1/applications/prepare")
      .send({ jobId: createdJobId, initialStatus: "INTERESTED" });

    expect(prepRes.status).toBe(200);
    const appData = prepRes.body.data;
    const appId = appData.id as string;

    expect(appData.status).toBe("INTERESTED");
    expect(appData.recommendedResumeId).toBe(backendResumeId);
    expect(appData.resumeId).toBe(backendResumeId);
    expect(appData.allAnswersApproved).toBe(false);
    expect(appData.questions.length).toBeGreaterThanOrEqual(3);
    expect(appData.questions[0].approved).toBe(false);
    expect(appData.questions[0].answer).toContain("NIT Surathkal");
    expect(appData.questions[0].answer).toContain("Distributed Ledger API");
    expect(appData.autofill.safetyGuarantee).toMatch(
      /never submits applications automatically/i
    );
    expect(appData.history[0].action).toBe("PREPARED");

    // 3. Cannot mark APPLIED while unapproved & unconfirmed
    const prematureApply = await ownerAgent
      .patch(`/api/v1/applications/${appId}`)
      .send({ status: "APPLIED" });
    expect(prematureApply.status).toBe(400);
    expect(prematureApply.body.error.code).toBe("MANUAL_CONFIRMATION_REQUIRED");

    // 4. Edit answer text -> requires approval, then approve all answers
    const q0Id = appData.questions[0].id as string;
    const editAns = await ownerAgent
      .patch(`/api/v1/applications/${appId}/answers`)
      .send({
        answers: [
          {
            questionId: q0Id,
            answer: "Edited custom answer referencing Distributed Ledger API."
          }
        ]
      });
    expect(editAns.status).toBe(200);
    expect(editAns.body.data.questions[0].editedByUser).toBe(true);
    expect(editAns.body.data.questions[0].approved).toBe(false);
    expect(editAns.body.data.allAnswersApproved).toBe(false);

    // Add a custom question
    const customQRes = await ownerAgent
      .post(`/api/v1/applications/${appId}/questions`)
      .send({
        prompt: "What is your GitHub URL?",
        type: "URL",
        required: true
      });
    expect(customQRes.status).toBe(201);
    const addedQ = customQRes.body.data.questions.find(
      (q: { prompt: string }) => q.prompt === "What is your GitHub URL?"
    );
    expect(addedQ.answer).toBe("https://github.com/meera-test");

    // Approve all answers
    const approveRes = await ownerAgent
      .patch(`/api/v1/applications/${appId}/answers`)
      .send({ answers: [], approveAll: true });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.allAnswersApproved).toBe(true);

    // Switch resume version explicitly to mlResumeId & record portal open
    const switchResume = await ownerAgent
      .patch(`/api/v1/applications/${appId}`)
      .send({ resumeId: mlResumeId, recordPortalOpen: true });
    expect(switchResume.status).toBe(200);
    expect(switchResume.body.data.resumeId).toBe(mlResumeId);
    expect(switchResume.body.data.portalOpenedAt).not.toBeNull();

    // 5. Track status lifecycle across all 8 statuses & verify ApplicationHistory
    const transitions = [
      "SAVED",
      "APPLIED",
      "ONLINE_ASSESSMENT",
      "INTERVIEW",
      "SELECTED",
      "REJECTED",
      "WITHDRAWN"
    ] as const;

    for (const nextStatus of transitions) {
      const trRes = await ownerAgent
        .patch(`/api/v1/applications/${appId}`)
        .send({
          status: nextStatus,
          statusNote: `Transitioned to ${nextStatus}`
        });
      expect(trRes.status).toBe(200);
      expect(trRes.body.data.status).toBe(nextStatus);
      if (nextStatus === "APPLIED") {
        expect(trRes.body.data.appliedAt).not.toBeNull();
      }
    }

    const detailRes = await ownerAgent.get(`/api/v1/applications/${appId}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.history.length).toBeGreaterThanOrEqual(10);

    const listRes = await ownerAgent.get("/api/v1/applications?status=WITHDRAWN");
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.applications).toHaveLength(1);
    expect(listRes.body.data.countsByStatus.WITHDRAWN).toBe(1);

    // 6. Strict ownership isolation against another student
    const intruderAgent = request.agent(app);
    await intruderAgent.post("/api/v1/auth/register").send({
      fullName: "Intruder Student",
      email: intruderEmail,
      password: "Password123"
    });

    const getForbidden = await intruderAgent.get(`/api/v1/applications/${appId}`);
    expect(getForbidden.status).toBe(403);

    const patchForbidden = await intruderAgent
      .patch(`/api/v1/applications/${appId}`)
      .send({ status: "REJECTED" });
    expect(patchForbidden.status).toBe(403);

    const ansForbidden = await intruderAgent
      .patch(`/api/v1/applications/${appId}/answers`)
      .send({ answers: [], approveAll: true });
    expect(ansForbidden.status).toBe(403);

    const stealResumeForbidden = await intruderAgent
      .post("/api/v1/applications/prepare")
      .send({ jobId: createdJobId, resumeId: backendResumeId });
    expect(stealResumeForbidden.status).toBe(403);

    const delForbidden = await intruderAgent.delete(
      `/api/v1/applications/${appId}`
    );
    expect(delForbidden.status).toBe(403);

    // Owner deletes application cleanly
    const ownerDel = await ownerAgent.delete(`/api/v1/applications/${appId}`);
    expect(ownerDel.status).toBe(200);
  });
});

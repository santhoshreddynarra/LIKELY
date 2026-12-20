import crypto from "node:crypto";
import {
  resolveJobExternalApplicationUrl,
  sanitizeExternalJobUrl,
  type ApplicationHistoryEntry,
  ApplicationListResponse,
  ApplicationQuestionDraft,
  ApplicationStatus,
  ApplicationSummary,
  AutofillBundle,
  PortalSupportLevel,
  ResumeCandidateScore,
  StructuredResumeData
} from "@likely/shared";
import type { Prisma } from "@prisma/client";
import { getPrismaClient } from "../../config/prisma";
import {
  AppError,
  ForbiddenError,
  NotFoundError
} from "../../utils/appError";
import { jobInclude, serializeJob } from "../jobs/jobs.serializer";
import {
  evaluateStudentJobMatch,
  type MatchJobInput
} from "../matching/matching.engine";
import { loadStudentMatchInput } from "../matching/matching.service";
import { generateDraftForQuestion } from "./answerDraftGenerator";
import type {
  AddCustomQuestionBody,
  ListApplicationsQuery,
  PrepareApplicationBody,
  UpdateApplicationAnswersBody,
  UpdateApplicationBody
} from "./applications.schema";
import { buildSafeAutofillBundle } from "./autofillBuilder";
import {
  extractApplicationQuestionsFromPortal,
  type PortalHttpFetcher
} from "./questionExtractor";
import {
  rankResumesForJob,
  type CandidateResumeRecord
} from "./resumeSelector";

const ALL_STATUSES: ApplicationStatus[] = [
  "INTERESTED",
  "SAVED",
  "APPLIED",
  "ONLINE_ASSESSMENT",
  "INTERVIEW",
  "SELECTED",
  "REJECTED",
  "WITHDRAWN"
];

const applicationInclude = {
  job: {
    include: jobInclude
  },
  history: {
    orderBy: { createdAt: "desc" as const }
  }
} satisfies Prisma.ApplicationInclude;

type ApplicationWithRelations = Prisma.ApplicationGetPayload<{
  include: typeof applicationInclude;
}>;

function serializeHistoryEntry(row: {
  id: string;
  applicationId: string;
  previousStatus: ApplicationStatus | null;
  nextStatus: ApplicationStatus;
  action: string;
  note: string | null;
  metadata: Prisma.JsonValue | null;
  createdAt: Date;
}): ApplicationHistoryEntry {
  return {
    id: row.id,
    applicationId: row.applicationId,
    previousStatus: row.previousStatus,
    nextStatus: row.nextStatus,
    action: row.action,
    note: row.note,
    metadata: (row.metadata as Record<string, unknown> | null) ?? null,
    createdAt: row.createdAt.toISOString()
  };
}

function serializeApplication(
  row: ApplicationWithRelations,
  resumeCandidates: ResumeCandidateScore[],
  savedJobIds?: Set<string>
): ApplicationSummary {
  const questions =
    (row.extractedQuestions as ApplicationQuestionDraft[] | null) ?? [];
  const autofill = (row.autofillPayload as AutofillBundle | null) ?? null;

  const resolvedExternalUrl =
    sanitizeExternalJobUrl(row.externalApplyUrl) ??
    resolveJobExternalApplicationUrl(row.job).url ??
    "";

  return {
    id: row.id,
    userId: row.userId,
    jobId: row.jobId,
    resumeId: row.resumeId,
    recommendedResumeId: row.recommendedResumeId,
    status: row.status,
    portalSupportLevel:
      (row.portalSupportLevel as PortalSupportLevel) ?? "MANUAL_ASSISTED",
    portalCompatibilityNote: row.portalCompatibilityNote,
    questions,
    allAnswersApproved: row.allAnswersApproved,
    autofill,
    externalApplyUrl: resolvedExternalUrl,
    portalOpenedAt: row.portalOpenedAt ? row.portalOpenedAt.toISOString() : null,
    appliedAt: row.appliedAt ? row.appliedAt.toISOString() : null,
    statusUpdatedAt: row.statusUpdatedAt.toISOString(),
    notes: row.notes,
    job: serializeJob(row.job, savedJobIds),
    resumeCandidates,
    history: row.history.map(serializeHistoryEntry),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  };
}

async function assertApplicationOwnership(
  userId: string,
  applicationId: string
): Promise<ApplicationWithRelations> {
  const prisma = getPrismaClient();
  const appRow = await prisma.application.findUnique({
    where: { id: applicationId },
    include: applicationInclude
  });

  if (!appRow) {
    throw new NotFoundError(`Application '${applicationId}' was not found`);
  }

  if (appRow.userId !== userId) {
    throw new ForbiddenError("You do not have access to this application");
  }

  return appRow;
}

async function loadUserResumes(userId: string): Promise<CandidateResumeRecord[]> {
  const prisma = getPrismaClient();
  const rows = await prisma.resume.findMany({
    where: { userId, parseStatus: { not: "FAILED" } },
    orderBy: [{ isPrimary: "desc" }, { createdAt: "desc" }]
  });

  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    fileName: r.fileName,
    parseStatus: r.parseStatus,
    parsedSkills: r.parsedSkills,
    parsedData: (r.parsedData as StructuredResumeData | null) ?? null,
    reviewedData: (r.reviewedData as StructuredResumeData | null) ?? null,
    extractedText: r.extractedText,
    isReviewed: r.isReviewed,
    isPrimary: r.isPrimary,
    updatedAt: r.updatedAt
  }));
}

function toMatchJob(job: ApplicationWithRelations["job"]): MatchJobInput & {
  companyName: string;
} {
  return {
    id: job.id,
    title: job.title,
    opportunityType: job.opportunityType,
    workMode: job.workMode,
    status: job.status,
    location: job.location,
    isIndiaRemote: job.isIndiaRemote,
    minCgpa: job.minCgpa,
    maxActiveBacklogs: job.maxActiveBacklogs,
    eligibleBranches: job.eligibleBranches,
    eligibleDegrees: job.eligibleDegrees,
    eligibleGradYears: job.eligibleGradYears,
    description: job.description,
    eligibilityNotes: job.eligibilityNotes,
    deadlineAt: job.deadlineAt,
    skills: job.skills,
    updatedAt: job.updatedAt,
    companyName: job.company.name
  };
}

export async function listApplicationsForUser(
  userId: string,
  query: ListApplicationsQuery
): Promise<ApplicationListResponse> {
  const prisma = getPrismaClient();

  const [allForCounts, filteredRows, savedRows, userResumes, studentBase] =
    await Promise.all([
      prisma.application.groupBy({
        by: ["status"],
        where: { userId },
        _count: { status: true }
      }),
      prisma.application.findMany({
        where: {
          userId,
          ...(query.status ? { status: query.status } : {})
        },
        include: applicationInclude,
        orderBy: { updatedAt: "desc" }
      }),
      prisma.savedJob.findMany({
        where: { userId },
        select: { jobId: true }
      }),
      loadUserResumes(userId),
      loadStudentMatchInput(userId)
    ]);

  const countsByStatus = Object.fromEntries(
    ALL_STATUSES.map((s) => [s, 0])
  ) as Record<ApplicationStatus, number>;

  for (const row of allForCounts) {
    countsByStatus[row.status] = row._count.status;
  }

  const savedSet = new Set(savedRows.map((s) => s.jobId));

  const serialized = filteredRows.map((row) => {
    const ranked = rankResumesForJob(
      {
        userId,
        profile: studentBase.profile,
        preference: studentBase.preference
      },
      userResumes,
      toMatchJob(row.job)
    );
    return serializeApplication(row, ranked.candidates, savedSet);
  });

  return {
    applications: serialized,
    countsByStatus
  };
}

export async function prepareApplicationForUser(
  userId: string,
  input: PrepareApplicationBody,
  options?: { fetcher?: PortalHttpFetcher }
): Promise<ApplicationSummary> {
  const prisma = getPrismaClient();

  const [userRecord, job, userResumes, studentBase, existing] =
    await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, email: true, fullName: true, profile: true }
      }),
      prisma.job.findUnique({
        where: { id: input.jobId },
        include: jobInclude
      }),
      loadUserResumes(userId),
      loadStudentMatchInput(userId),
      prisma.application.findUnique({
        where: { userId_jobId: { userId, jobId: input.jobId } },
        include: applicationInclude
      })
    ]);

  if (!userRecord) {
    throw new NotFoundError("Student user not found");
  }
  if (!job) {
    throw new NotFoundError(`Opportunity '${input.jobId}' was not found`);
  }

  if (input.resumeId) {
    const requestedResume = await prisma.resume.findUnique({
      where: { id: input.resumeId },
      select: { id: true, userId: true }
    });
    if (!requestedResume) {
      throw new NotFoundError(`Resume '${input.resumeId}' was not found`);
    }
    if (requestedResume.userId !== userId) {
      throw new ForbiddenError("You cannot use another user's resume");
    }
  }

  const jobForMatch: MatchJobInput & { companyName: string } = {
    id: job.id,
    title: job.title,
    opportunityType: job.opportunityType,
    workMode: job.workMode,
    status: job.status,
    location: job.location,
    isIndiaRemote: job.isIndiaRemote,
    minCgpa: job.minCgpa,
    maxActiveBacklogs: job.maxActiveBacklogs,
    eligibleBranches: job.eligibleBranches,
    eligibleDegrees: job.eligibleDegrees,
    eligibleGradYears: job.eligibleGradYears,
    description: job.description,
    eligibilityNotes: job.eligibilityNotes,
    deadlineAt: job.deadlineAt,
    skills: job.skills,
    updatedAt: job.updatedAt,
    companyName: job.company.name
  };

  const ranked = rankResumesForJob(
    {
      userId,
      profile: studentBase.profile,
      preference: studentBase.preference
    },
    userResumes,
    jobForMatch
  );

  // Preserve existing prepared workspace unless explicitly re-selecting resume/re-extracting
  if (existing && !input.resumeId && !input.allowExternalFetch) {
    return serializeApplication(existing, ranked.candidates);
  }

  const chosenResumeId =
    input.resumeId ?? existing?.resumeId ?? ranked.recommendedResumeId;
  const chosenResume =
    userResumes.find((r) => r.id === chosenResumeId) ?? null;

  const resolvedPortalUrl = resolveJobExternalApplicationUrl(job).url ?? "";

  const extraction = await extractApplicationQuestionsFromPortal(
    {
      title: job.title,
      companyName: job.company.name,
      location: job.location,
      workMode: job.workMode,
      applyUrl: resolvedPortalUrl,
      skills: job.skills.map((s) => s.name),
      eligibleGradYears: job.eligibleGradYears
    },
    {
      allowExternalFetch: input.allowExternalFetch,
      fetcher: options?.fetcher
    }
  );

  const studentWithChosenResume = {
    userId,
    profile: studentBase.profile,
    preference: studentBase.preference,
    primaryResume: chosenResume
      ? {
          id: chosenResume.id,
          title: chosenResume.title,
          parseStatus: chosenResume.parseStatus,
          parsedSkills: chosenResume.parsedSkills,
          parsedData: chosenResume.parsedData,
          reviewedData: chosenResume.reviewedData,
          extractedText: chosenResume.extractedText,
          isReviewed: chosenResume.isReviewed,
          updatedAt: chosenResume.updatedAt
        }
      : null
  };

  const match = evaluateStudentJobMatch(studentWithChosenResume, jobForMatch);

  const drafts = extraction.questions.map((q) =>
    generateDraftForQuestion(q, {
      fullName: userRecord.fullName,
      email: userRecord.email,
      phone: userRecord.profile?.phone ?? null,
      linkedinUrl: userRecord.profile?.linkedinUrl ?? null,
      githubUrl: userRecord.profile?.githubUrl ?? null,
      portfolioUrl: userRecord.profile?.portfolioUrl ?? null,
      student: studentWithChosenResume,
      selectedResume: chosenResume,
      job: jobForMatch,
      match
    })
  );

  const autofill = buildSafeAutofillBundle({
    portalSupportLevel: extraction.portalSupportLevel,
    portalUrl: resolvedPortalUrl,
    captchaOrLoginDetected: extraction.captchaOrLoginDetected,
    questions: drafts,
    studentName: userRecord.fullName,
    studentEmail: userRecord.email,
    phone: userRecord.profile?.phone ?? null,
    linkedinUrl: userRecord.profile?.linkedinUrl ?? null,
    githubUrl: userRecord.profile?.githubUrl ?? null,
    portfolioUrl: userRecord.profile?.portfolioUrl ?? null
  });

  const saved = await prisma.$transaction(async (tx) => {
    const appRow = await tx.application.upsert({
      where: {
        userId_jobId: { userId, jobId: job.id }
      },
      create: {
        userId,
        jobId: job.id,
        resumeId: chosenResumeId,
        recommendedResumeId: ranked.recommendedResumeId,
        status: input.initialStatus,
        portalSupportLevel: extraction.portalSupportLevel,
        portalCompatibilityNote: extraction.portalCompatibilityNote,
        extractedQuestions: drafts as unknown as Prisma.InputJsonValue,
        draftAnswers: drafts as unknown as Prisma.InputJsonValue,
        autofillPayload: autofill as unknown as Prisma.InputJsonValue,
        allAnswersApproved: false,
        externalApplyUrl: resolvedPortalUrl
      },
      update: {
        resumeId: chosenResumeId,
        recommendedResumeId: ranked.recommendedResumeId,
        portalSupportLevel: extraction.portalSupportLevel,
        portalCompatibilityNote: extraction.portalCompatibilityNote,
        extractedQuestions: drafts as unknown as Prisma.InputJsonValue,
        draftAnswers: drafts as unknown as Prisma.InputJsonValue,
        autofillPayload: autofill as unknown as Prisma.InputJsonValue,
        allAnswersApproved: false
      }
    });

    await tx.applicationHistory.create({
      data: {
        applicationId: appRow.id,
        userId,
        previousStatus: existing?.status ?? null,
        nextStatus: appRow.status,
        action: existing ? "WORKSPACE_REFRESHED" : "PREPARED",
        note: chosenResume
          ? `Prepared assisted draft using resume "${chosenResume.title}".`
          : "Prepared assisted draft using verified profile details.",
        metadata: {
          portalSupportLevel: extraction.portalSupportLevel,
          questionCount: drafts.length,
          recommendedResumeId: ranked.recommendedResumeId
        }
      }
    });

    return tx.application.findUniqueOrThrow({
      where: { id: appRow.id },
      include: applicationInclude
    });
  });

  return serializeApplication(saved, ranked.candidates);
}

export async function getApplicationByIdForUser(
  userId: string,
  applicationId: string
): Promise<ApplicationSummary> {
  const existing = await assertApplicationOwnership(userId, applicationId);
  const [userResumes, studentBase] = await Promise.all([
    loadUserResumes(userId),
    loadStudentMatchInput(userId)
  ]);

  const ranked = rankResumesForJob(
    {
      userId,
      profile: studentBase.profile,
      preference: studentBase.preference
    },
    userResumes,
    toMatchJob(existing.job)
  );

  return serializeApplication(existing, ranked.candidates);
}

export async function updateApplicationForUser(
  userId: string,
  applicationId: string,
  input: UpdateApplicationBody
): Promise<ApplicationSummary> {
  const prisma = getPrismaClient();
  const existing = await assertApplicationOwnership(userId, applicationId);
  const currentQuestions =
    (existing.extractedQuestions as ApplicationQuestionDraft[] | null) ?? [];

  if (input.resumeId) {
    const targetResume = await prisma.resume.findUnique({
      where: { id: input.resumeId },
      select: { id: true, userId: true }
    });
    if (!targetResume) {
      throw new NotFoundError(`Resume '${input.resumeId}' was not found`);
    }
    if (targetResume.userId !== userId) {
      throw new ForbiddenError("You cannot attach another user's resume");
    }
  }

  // Enforce human-in-the-loop before marking APPLIED
  if (
    input.status === "APPLIED" &&
    existing.status !== "APPLIED" &&
    currentQuestions.length > 0 &&
    !existing.allAnswersApproved &&
    input.confirmManualSubmission !== true
  ) {
    throw new AppError(
      "Review and approve drafted answers or confirm manual submission on the official portal before marking as Applied.",
      {
        statusCode: 400,
        code: "MANUAL_CONFIRMATION_REQUIRED"
      }
    );
  }

  const nextStatus = input.status ?? existing.status;
  const statusChanged =
    input.status !== undefined && input.status !== existing.status;
  const resumeChanged =
    input.resumeId !== undefined && input.resumeId !== existing.resumeId;

  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.application.update({
      where: { id: existing.id },
      data: {
        ...(input.status !== undefined
          ? {
              status: input.status,
              statusUpdatedAt: new Date(),
              ...(input.status === "APPLIED" && !existing.appliedAt
                ? { appliedAt: new Date() }
                : {})
            }
          : {}),
        ...(input.resumeId !== undefined ? { resumeId: input.resumeId } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        ...(input.recordPortalOpen ? { portalOpenedAt: new Date() } : {})
      }
    });

    if (statusChanged) {
      await tx.applicationHistory.create({
        data: {
          applicationId: existing.id,
          userId,
          previousStatus: existing.status,
          nextStatus,
          action:
            nextStatus === "APPLIED" ? "CONFIRMED_APPLIED" : "STATUS_CHANGED",
          note:
            input.statusNote ??
            (nextStatus === "APPLIED"
              ? "Student confirmed manual submission on official portal."
              : `Status updated from ${existing.status} to ${nextStatus}.`)
        }
      });
    }

    if (resumeChanged) {
      await tx.applicationHistory.create({
        data: {
          applicationId: existing.id,
          userId,
          previousStatus: existing.status,
          nextStatus,
          action: "RESUME_SELECTED",
          note: `Selected resume version changed (${input.resumeId ?? "none"}).`
        }
      });
    }

    if (input.recordPortalOpen) {
      await tx.applicationHistory.create({
        data: {
          applicationId: existing.id,
          userId,
          previousStatus: existing.status,
          nextStatus,
          action: "PORTAL_OPENED",
          note: "Opened official application link for manual review & submission."
        }
      });
    }

    return tx.application.findUniqueOrThrow({
      where: { id: row.id },
      include: applicationInclude
    });
  });

  const [userResumes, studentBase] = await Promise.all([
    loadUserResumes(userId),
    loadStudentMatchInput(userId)
  ]);
  const ranked = rankResumesForJob(
    {
      userId,
      profile: studentBase.profile,
      preference: studentBase.preference
    },
    userResumes,
    toMatchJob(updated.job)
  );

  return serializeApplication(updated, ranked.candidates);
}

export async function updateApplicationAnswersForUser(
  userId: string,
  applicationId: string,
  input: UpdateApplicationAnswersBody
): Promise<ApplicationSummary> {
  const prisma = getPrismaClient();
  const existing = await assertApplicationOwnership(userId, applicationId);
  const userRecord = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { email: true, fullName: true, profile: true }
  });

  const currentQuestions =
    (existing.extractedQuestions as ApplicationQuestionDraft[] | null) ?? [];
  const answerPatchMap = new Map(
    input.answers.map((item) => [item.questionId, item])
  );

  let editedCount = 0;
  let approvedCount = 0;

  const updatedQuestions: ApplicationQuestionDraft[] = currentQuestions.map(
    (q) => {
      const patch = answerPatchMap.get(q.id);
      const nextAnswer =
        patch?.answer !== undefined ? patch.answer : q.answer;
      const didEditText =
        patch?.answer !== undefined && patch.answer !== q.answer;

      let nextApproved = q.approved;
      if (input.approveAll === true) {
        nextApproved = true;
      } else if (patch?.approved !== undefined) {
        nextApproved = patch.approved;
      } else if (didEditText) {
        // Explicit re-approval required after text edit unless approved in same call
        nextApproved = false;
      }

      if (didEditText) editedCount += 1;
      if (nextApproved && !q.approved) approvedCount += 1;

      return {
        ...q,
        answer: nextAnswer,
        approved: nextApproved,
        editedByUser: q.editedByUser || didEditText
      };
    }
  );

  const allApproved =
    updatedQuestions.length > 0 && updatedQuestions.every((q) => q.approved);

  const autofill = buildSafeAutofillBundle({
    portalSupportLevel:
      (existing.portalSupportLevel as PortalSupportLevel) ?? "MANUAL_ASSISTED",
    portalUrl: existing.externalApplyUrl,
    captchaOrLoginDetected: Boolean(
      existing.portalCompatibilityNote?.toLowerCase().includes("captcha")
    ),
    questions: updatedQuestions,
    studentName: userRecord.fullName,
    studentEmail: userRecord.email,
    phone: userRecord.profile?.phone ?? null,
    linkedinUrl: userRecord.profile?.linkedinUrl ?? null,
    githubUrl: userRecord.profile?.githubUrl ?? null,
    portfolioUrl: userRecord.profile?.portfolioUrl ?? null
  });

  const saved = await prisma.$transaction(async (tx) => {
    const row = await tx.application.update({
      where: { id: existing.id },
      data: {
        extractedQuestions: updatedQuestions as unknown as Prisma.InputJsonValue,
        draftAnswers: updatedQuestions as unknown as Prisma.InputJsonValue,
        autofillPayload: autofill as unknown as Prisma.InputJsonValue,
        allAnswersApproved: allApproved
      }
    });

    await tx.applicationHistory.create({
      data: {
        applicationId: existing.id,
        userId,
        previousStatus: existing.status,
        nextStatus: existing.status,
        action:
          allApproved && input.approveAll
            ? "ANSWERS_APPROVED"
            : editedCount > 0
              ? "ANSWERS_EDITED"
              : "ANSWERS_REVIEWED",
        note: `Updated ${editedCount} draft answer(s); approved status: ${updatedQuestions.filter((q) => q.approved).length}/${updatedQuestions.length}.`,
        metadata: { editedCount, approvedCount, allApproved }
      }
    });

    return tx.application.findUniqueOrThrow({
      where: { id: row.id },
      include: applicationInclude
    });
  });

  const [userResumes, studentBase] = await Promise.all([
    loadUserResumes(userId),
    loadStudentMatchInput(userId)
  ]);
  const ranked = rankResumesForJob(
    {
      userId,
      profile: studentBase.profile,
      preference: studentBase.preference
    },
    userResumes,
    toMatchJob(saved.job)
  );

  return serializeApplication(saved, ranked.candidates);
}

export async function addCustomQuestionToApplication(
  userId: string,
  applicationId: string,
  input: AddCustomQuestionBody
): Promise<ApplicationSummary> {
  const prisma = getPrismaClient();
  const existing = await assertApplicationOwnership(userId, applicationId);

  const [userRecord, userResumes, studentBase] = await Promise.all([
    prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { email: true, fullName: true, profile: true }
    }),
    loadUserResumes(userId),
    loadStudentMatchInput(userId)
  ]);

  const chosenResume =
    userResumes.find((r) => r.id === existing.resumeId) ??
    userResumes[0] ??
    null;

  const jobForMatch = toMatchJob(existing.job);
  const studentCtx = {
    userId,
    profile: studentBase.profile,
    preference: studentBase.preference,
    primaryResume: chosenResume
      ? {
          id: chosenResume.id,
          title: chosenResume.title,
          parseStatus: chosenResume.parseStatus,
          parsedSkills: chosenResume.parsedSkills,
          parsedData: chosenResume.parsedData,
          reviewedData: chosenResume.reviewedData,
          extractedText: chosenResume.extractedText,
          isReviewed: chosenResume.isReviewed,
          updatedAt: chosenResume.updatedAt
        }
      : null
  };
  const match = evaluateStudentJobMatch(studentCtx, jobForMatch);

  const customDraft = generateDraftForQuestion(
    {
      id: `custom-${crypto.randomBytes(4).toString("hex")}`,
      prompt: input.prompt,
      fieldName: `custom_${Date.now()}`,
      type: input.type,
      required: input.required,
      options: [],
      source: "CUSTOM"
    },
    {
      fullName: userRecord.fullName,
      email: userRecord.email,
      phone: userRecord.profile?.phone ?? null,
      linkedinUrl: userRecord.profile?.linkedinUrl ?? null,
      githubUrl: userRecord.profile?.githubUrl ?? null,
      portfolioUrl: userRecord.profile?.portfolioUrl ?? null,
      student: studentCtx,
      selectedResume: chosenResume,
      job: jobForMatch,
      match
    }
  );

  const existingQuestions =
    (existing.extractedQuestions as ApplicationQuestionDraft[] | null) ?? [];
  const nextQuestions = [...existingQuestions, customDraft];

  const saved = await prisma.$transaction(async (tx) => {
    const row = await tx.application.update({
      where: { id: existing.id },
      data: {
        extractedQuestions: nextQuestions as unknown as Prisma.InputJsonValue,
        draftAnswers: nextQuestions as unknown as Prisma.InputJsonValue,
        allAnswersApproved: false
      }
    });

    await tx.applicationHistory.create({
      data: {
        applicationId: existing.id,
        userId,
        previousStatus: existing.status,
        nextStatus: existing.status,
        action: "CUSTOM_QUESTION_ADDED",
        note: `Added custom question and drafted response: "${input.prompt.slice(0, 80)}".`
      }
    });

    return tx.application.findUniqueOrThrow({
      where: { id: row.id },
      include: applicationInclude
    });
  });

  const ranked = rankResumesForJob(
    {
      userId,
      profile: studentBase.profile,
      preference: studentBase.preference
    },
    userResumes,
    jobForMatch
  );

  return serializeApplication(saved, ranked.candidates);
}

export async function deleteApplicationForUser(
  userId: string,
  applicationId: string
): Promise<{ id: string; deleted: true }> {
  const existing = await assertApplicationOwnership(userId, applicationId);
  const prisma = getPrismaClient();
  await prisma.application.delete({ where: { id: existing.id } });
  return { id: existing.id, deleted: true };
}

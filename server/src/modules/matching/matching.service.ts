import type {
  EligibilityStatus,
  JobMatchSummary,
  JobSummary,
  MatchExplanation,
  PaginationMeta,
  RecalculateMatchesResponse,
  RecommendedMatchesResponse,
  StructuredResumeData
} from "@likely/shared";
import type { JobMatch, Prisma } from "@prisma/client";
import { getPrismaClient } from "../../config/prisma";
import { NotFoundError } from "../../utils/appError";
import {
  jobInclude,
  serializeJob,
  type JobWithRelations
} from "../jobs/jobs.serializer";
import {
  computeJobMatchHash,
  computeStudentMatchHash,
  evaluateStudentJobMatch,
  type MatchJobInput,
  type MatchStudentInput
} from "./matching.engine";
import type { RecommendedMatchesQuery } from "./matching.schema";

const ELIGIBILITY_RANK: Record<EligibilityStatus, number> = {
  ELIGIBLE: 0,
  POSSIBLY_ELIGIBLE: 1,
  UNKNOWN: 2,
  INELIGIBLE: 3
};

export function compareEligibilityPriority(
  a: EligibilityStatus,
  b: EligibilityStatus
): number {
  return ELIGIBILITY_RANK[a] - ELIGIBILITY_RANK[b];
}

function toMatchJobInput(job: JobWithRelations): MatchJobInput {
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
    updatedAt: job.updatedAt
  };
}

function serializeJobMatchRow(row: JobMatch, isCached: boolean): JobMatchSummary {
  return {
    jobId: row.jobId,
    userId: row.userId,
    resumeId: row.resumeId,
    eligibilityStatus: row.eligibilityStatus,
    overallScore: row.overallScore,
    skillScore: row.skillScore,
    educationScore: row.educationScore,
    roleScore: row.roleScore,
    locationScore: row.locationScore,
    matchedSkills: row.matchedSkills,
    missingRequiredSkills: row.missingRequiredSkills,
    preferredSkills: row.preferredSkills,
    explanation: row.explanation as unknown as MatchExplanation,
    isCached,
    computedAt: row.computedAt.toISOString()
  };
}

export async function loadStudentMatchInput(
  userId: string
): Promise<MatchStudentInput> {
  const prisma = getPrismaClient();

  const [profile, preference, candidateResumes] = await Promise.all([
    prisma.studentProfile.findUnique({ where: { userId } }),
    prisma.userPreference.findUnique({ where: { userId } }),
    prisma.resume.findMany({
      where: {
        userId,
        parseStatus: { not: "FAILED" }
      },
      orderBy: [{ isPrimary: "desc" }, { createdAt: "desc" }],
      take: 2
    })
  ]);

  const primaryResume = candidateResumes[0] ?? null;

  return {
    userId,
    profile: profile
      ? {
          collegeName: profile.collegeName,
          degree: profile.degree,
          branch: profile.branch,
          graduationYear: profile.graduationYear,
          cgpa: profile.cgpa,
          activeBacklogs: profile.activeBacklogs,
          city: profile.city,
          state: profile.state,
          skills: profile.skills,
          updatedAt: profile.updatedAt
        }
      : null,
    preference: preference
      ? {
          preferredRoles: preference.preferredRoles,
          preferredTypes: preference.preferredTypes,
          preferredWorkModes: preference.preferredWorkModes,
          preferredLocations: preference.preferredLocations,
          updatedAt: preference.updatedAt
        }
      : null,
    primaryResume: primaryResume
      ? {
          id: primaryResume.id,
          title: primaryResume.title,
          parseStatus: primaryResume.parseStatus,
          parsedSkills: primaryResume.parsedSkills,
          parsedData:
            (primaryResume.parsedData as StructuredResumeData | null) ?? null,
          reviewedData:
            (primaryResume.reviewedData as StructuredResumeData | null) ?? null,
          extractedText: primaryResume.extractedText,
          isReviewed: primaryResume.isReviewed,
          updatedAt: primaryResume.updatedAt
        }
      : null
  };
}

export async function ensureMatchesForJobs(
  userId: string,
  jobs: JobWithRelations[],
  options?: { forceRecalculate?: boolean }
): Promise<{
  matchByJobId: Map<string, JobMatchSummary>;
  cacheHits: number;
  recalculated: number;
  primaryResumeId: string | null;
  primaryResumeTitle: string | null;
}> {
  const matchByJobId = new Map<string, JobMatchSummary>();
  if (jobs.length === 0) {
    const student = await loadStudentMatchInput(userId);
    return {
      matchByJobId,
      cacheHits: 0,
      recalculated: 0,
      primaryResumeId: student.primaryResume?.id ?? null,
      primaryResumeTitle: student.primaryResume?.title ?? null
    };
  }

  const prisma = getPrismaClient();
  const student = await loadStudentMatchInput(userId);
  const studentHash = computeStudentMatchHash(student);
  const forceRecalculate = options?.forceRecalculate === true;

  const existingRows = await prisma.jobMatch.findMany({
    where: {
      userId,
      jobId: { in: jobs.map((j) => j.id) }
    }
  });
  const existingMap = new Map(existingRows.map((row) => [row.jobId, row]));

  let cacheHits = 0;
  let recalculated = 0;
  const now = new Date();
  const toPersist: Array<{
    jobId: string;
    computed: ReturnType<typeof evaluateStudentJobMatch>;
  }> = [];

  for (const job of jobs) {
    const jobInput = toMatchJobInput(job);
    const jobHash = computeJobMatchHash(jobInput);
    const cached = existingMap.get(job.id);

    if (
      !forceRecalculate &&
      cached &&
      cached.studentSnapshotHash === studentHash &&
      cached.jobSnapshotHash === jobHash
    ) {
      matchByJobId.set(job.id, serializeJobMatchRow(cached, true));
      cacheHits += 1;
      continue;
    }

    const computed = evaluateStudentJobMatch(student, jobInput, now);
    toPersist.push({ jobId: job.id, computed });
    recalculated += 1;
  }

  if (toPersist.length > 0) {
    const liveJobs = new Set(
      (
        await prisma.job.findMany({
          where: { id: { in: toPersist.map((item) => item.jobId) } },
          select: { id: true }
        })
      ).map((j) => j.id)
    );

    for (const item of toPersist) {
      if (!liveJobs.has(item.jobId)) {
        continue;
      }
      const { computed } = item;
      try {
        const persisted = await prisma.jobMatch.upsert({
          where: {
            userId_jobId: {
              userId,
              jobId: computed.jobId
            }
          },
          create: {
            userId,
            jobId: computed.jobId,
            resumeId: computed.resumeId,
            eligibilityStatus: computed.eligibilityStatus,
            overallScore: computed.overallScore,
            skillScore: computed.skillScore,
            educationScore: computed.educationScore,
            roleScore: computed.roleScore,
            locationScore: computed.locationScore,
            semanticSimilarity: computed.semanticSimilarity,
            matchedSkills: computed.matchedSkills,
            missingRequiredSkills: computed.missingRequiredSkills,
            preferredSkills: computed.preferredSkills,
            explanation:
              computed.explanation as unknown as Prisma.InputJsonValue,
            studentSnapshotHash: computed.studentSnapshotHash,
            jobSnapshotHash: computed.jobSnapshotHash,
            computedAt: now
          },
          update: {
            resumeId: computed.resumeId,
            eligibilityStatus: computed.eligibilityStatus,
            overallScore: computed.overallScore,
            skillScore: computed.skillScore,
            educationScore: computed.educationScore,
            roleScore: computed.roleScore,
            locationScore: computed.locationScore,
            semanticSimilarity: computed.semanticSimilarity,
            matchedSkills: computed.matchedSkills,
            missingRequiredSkills: computed.missingRequiredSkills,
            preferredSkills: computed.preferredSkills,
            explanation:
              computed.explanation as unknown as Prisma.InputJsonValue,
            studentSnapshotHash: computed.studentSnapshotHash,
            jobSnapshotHash: computed.jobSnapshotHash,
            computedAt: now
          }
        });
        matchByJobId.set(item.jobId, serializeJobMatchRow(persisted, false));
      } catch (err) {
        // Ignore P2003/P2025 if a job or user was concurrently deleted by cleanup/tests
        const code =
          typeof err === "object" && err !== null && "code" in err
            ? String((err as { code: unknown }).code)
            : "";
        if (code !== "P2003" && code !== "P2025") {
          throw err;
        }
      }
    }
  }

  return {
    matchByJobId,
    cacheHits,
    recalculated,
    primaryResumeId: student.primaryResume?.id ?? null,
    primaryResumeTitle: student.primaryResume?.title ?? null
  };
}

export async function getRecommendedMatchesForUser(
  userId: string,
  query: RecommendedMatchesQuery
): Promise<{
  payload: RecommendedMatchesResponse;
  meta: PaginationMeta;
}> {
  const prisma = getPrismaClient();
  const skip = (query.page - 1) * query.limit;

  const where: Prisma.JobWhereInput = {
    status: "ACTIVE",
    ...(query.opportunityType ? { opportunityType: query.opportunityType } : {}),
    ...(query.workMode ? { workMode: query.workMode } : {})
  };

  const [activeJobs, savedRows] = await Promise.all([
    prisma.job.findMany({
      where,
      include: jobInclude,
      orderBy: [{ postedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
      take: 250
    }),
    prisma.savedJob.findMany({
      where: { userId },
      select: { jobId: true }
    })
  ]);

  const savedJobIds = new Set(savedRows.map((row) => row.jobId));
  const {
    matchByJobId,
    cacheHits,
    recalculated,
    primaryResumeId,
    primaryResumeTitle
  } = await ensureMatchesForJobs(userId, activeJobs);

  let eligibleCount = 0;
  let possiblyEligibleCount = 0;
  let ineligibleCount = 0;
  let unknownCount = 0;

  const evaluatedJobs: Array<{
    job: JobWithRelations;
    match: JobMatchSummary;
  }> = [];

  for (const job of activeJobs) {
    const match = matchByJobId.get(job.id);
    if (!match) continue;
    evaluatedJobs.push({ job, match });

    if (match.eligibilityStatus === "ELIGIBLE") eligibleCount += 1;
    else if (match.eligibilityStatus === "POSSIBLY_ELIGIBLE")
      possiblyEligibleCount += 1;
    else if (match.eligibilityStatus === "INELIGIBLE") ineligibleCount += 1;
    else unknownCount += 1;
  }

  const filtered = evaluatedJobs.filter(({ match }) => {
    if (query.eligibility) {
      return match.eligibilityStatus === query.eligibility;
    }
    if (query.includeIneligible) {
      return true;
    }
    return match.eligibilityStatus !== "INELIGIBLE";
  });

  filtered.sort((a, b) => {
    const eligDiff = compareEligibilityPriority(
      a.match.eligibilityStatus,
      b.match.eligibilityStatus
    );
    if (eligDiff !== 0) return eligDiff;
    if (b.match.overallScore !== a.match.overallScore) {
      return b.match.overallScore - a.match.overallScore;
    }
    const timeA = (a.job.postedAt ?? a.job.createdAt).getTime();
    const timeB = (b.job.postedAt ?? b.job.createdAt).getTime();
    return timeB - timeA;
  });

  const total = filtered.length;
  const paged = filtered.slice(skip, skip + query.limit);

  return {
    payload: {
      jobs: paged.map(({ job, match }) =>
        serializeJob(job, savedJobIds, match)
      ),
      summary: {
        totalActiveJobs: evaluatedJobs.length,
        eligibleCount,
        possiblyEligibleCount,
        ineligibleCount,
        unknownCount,
        cacheHits,
        recalculated,
        primaryResumeId,
        primaryResumeTitle
      }
    },
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit))
    }
  };
}

export async function getMatchForJobIdentifier(
  userId: string,
  identifier: string
): Promise<{ job: JobSummary; match: JobMatchSummary }> {
  const prisma = getPrismaClient();

  const job = await prisma.job.findFirst({
    where: {
      OR: [{ id: identifier }, { slug: identifier }]
    },
    include: jobInclude
  });

  if (!job) {
    throw new NotFoundError(`Opportunity '${identifier}' was not found`);
  }

  const [savedRow, { matchByJobId }] = await Promise.all([
    prisma.savedJob.findUnique({
      where: {
        userId_jobId: { userId, jobId: job.id }
      },
      select: { jobId: true }
    }),
    ensureMatchesForJobs(userId, [job])
  ]);

  const savedSet = savedRow ? new Set([savedRow.jobId]) : new Set<string>();
  const match = matchByJobId.get(job.id);
  if (!match) {
    throw new NotFoundError(`Could not compute match for job '${identifier}'`);
  }

  return {
    job: serializeJob(job, savedSet, match),
    match
  };
}

export async function recalculateMatchesForUser(
  userId: string,
  options?: {
    jobIds?: string[];
    onlyExistingCache?: boolean;
  }
): Promise<RecalculateMatchesResponse> {
  const prisma = getPrismaClient();

  const where: Prisma.JobWhereInput = options?.jobIds?.length
    ? { id: { in: options.jobIds } }
    : options?.onlyExistingCache
      ? { matches: { some: { userId } } }
      : {
          OR: [{ status: "ACTIVE" }, { matches: { some: { userId } } }]
        };

  const jobs = await prisma.job.findMany({
    where,
    include: jobInclude,
    take: 250
  });

  const { matchByJobId, recalculated } = await ensureMatchesForJobs(
    userId,
    jobs,
    { forceRecalculate: true }
  );

  let eligibleCount = 0;
  let possiblyEligibleCount = 0;
  let ineligibleCount = 0;
  let unknownCount = 0;

  for (const match of matchByJobId.values()) {
    if (match.eligibilityStatus === "ELIGIBLE") eligibleCount += 1;
    else if (match.eligibilityStatus === "POSSIBLY_ELIGIBLE")
      possiblyEligibleCount += 1;
    else if (match.eligibilityStatus === "INELIGIBLE") ineligibleCount += 1;
    else unknownCount += 1;
  }

  return {
    recalculatedCount: recalculated,
    eligibleCount,
    possiblyEligibleCount,
    ineligibleCount,
    unknownCount,
    computedAt: new Date().toISOString()
  };
}

export async function recalculateMatchesForJobs(jobIds: string[]): Promise<void> {
  const uniqueJobIds = Array.from(new Set(jobIds.filter(Boolean)));
  if (uniqueJobIds.length === 0) return;

  const prisma = getPrismaClient();
  const existingMatches = await prisma.jobMatch.findMany({
    where: { jobId: { in: uniqueJobIds } },
    select: { userId: true }
  });

  const userIds = Array.from(new Set(existingMatches.map((m) => m.userId)));
  for (const userId of userIds) {
    await recalculateMatchesForUser(userId, { jobIds: uniqueJobIds });
  }
}

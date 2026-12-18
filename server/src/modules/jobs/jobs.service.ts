import type {
  AuthUser,
  JobMatchSummary,
  JobSummary,
  PaginationMeta
} from "@likely/shared";
import type { Prisma } from "@prisma/client";
import { getPrismaClient } from "../../config/prisma";
import { NotFoundError, UnauthorizedError } from "../../utils/appError";
import {
  compareEligibilityPriority,
  ensureMatchesForJobs
} from "../matching/matching.service";
import type { ListJobsQuery } from "./jobs.schema";
import {
  jobInclude,
  serializeJob,
  type JobWithRelations
} from "./jobs.serializer";

export { jobInclude, serializeJob, type JobWithRelations };

function normalizeSkillToken(skill: string): string {
  return skill.trim().toLowerCase().replace(/\s+/g, "-");
}

function computeRelevanceScore(
  job: JobWithRelations,
  search: string | undefined,
  studentContext: {
    graduationYear: number | null;
    branch: string | null;
    degree: string | null;
    skills: string[];
    preferredTypes: string[];
    preferredWorkModes: string[];
    preferredLocations: string[];
  } | null
): number {
  let score = 0;

  if (search) {
    const terms = search
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);

    const titleLower = job.title.toLowerCase();
    const companyLower = job.company.name.toLowerCase();
    const descLower = job.description.toLowerCase();
    const skillNames = job.skills.map((s) => s.name.toLowerCase());

    for (const term of terms) {
      if (titleLower.includes(term)) score += 40;
      if (companyLower.includes(term)) score += 25;
      if (skillNames.some((s) => s.includes(term))) score += 20;
      if (descLower.includes(term)) score += 10;
    }
  }

  if (studentContext) {
    if (
      studentContext.graduationYear &&
      job.eligibleGradYears.includes(studentContext.graduationYear)
    ) {
      score += 15;
    }

    if (
      studentContext.branch &&
      (job.eligibleBranches.includes(studentContext.branch.toUpperCase()) ||
        job.eligibleBranches.includes("ALL"))
    ) {
      score += 12;
    }

    if (
      studentContext.degree &&
      job.eligibleDegrees.some(
        (deg) => deg.toLowerCase() === studentContext.degree?.toLowerCase()
      )
    ) {
      score += 10;
    }

    if (studentContext.skills.length > 0) {
      const studentSkillSet = new Set(
        studentContext.skills.map(normalizeSkillToken)
      );
      let skillOverlap = 0;
      for (const skill of job.skills) {
        if (studentSkillSet.has(skill.normalizedName)) {
          skillOverlap += 5;
        }
      }
      score += Math.min(25, skillOverlap);
    }

    if (studentContext.preferredTypes.includes(job.opportunityType)) {
      score += 8;
    }

    if (studentContext.preferredWorkModes.includes(job.workMode)) {
      score += 8;
    }

    if (
      studentContext.preferredLocations.some((loc) =>
        job.location.toLowerCase().includes(loc.toLowerCase())
      )
    ) {
      score += 8;
    }
  }

  return score;
}

export async function listActiveJobs(
  query: ListJobsQuery,
  authUser?: AuthUser | null
): Promise<{
  items: JobSummary[];
  meta: PaginationMeta;
}> {
  const prisma = getPrismaClient();
  const skip = (query.page - 1) * query.limit;

  if (query.savedOnly && !authUser) {
    throw new UnauthorizedError(
      "Sign in to view your saved opportunities",
      "AUTH_REQUIRED"
    );
  }

  const andClauses: Prisma.JobWhereInput[] = [];

  if (query.search) {
    andClauses.push({
      OR: [
        { title: { contains: query.search, mode: "insensitive" } },
        { description: { contains: query.search, mode: "insensitive" } },
        { company: { name: { contains: query.search, mode: "insensitive" } } },
        {
          skills: {
            some: {
              name: { contains: query.search, mode: "insensitive" }
            }
          }
        }
      ]
    });
  }

  if (query.branch) {
    const normalizedBranch = query.branch.trim().toUpperCase();
    andClauses.push({
      eligibleBranches: { hasSome: [normalizedBranch, "ALL"] }
    });
  }

  if (query.degree) {
    const trimmedDegree = query.degree.trim();
    andClauses.push({
      eligibleDegrees: { hasSome: [trimmedDegree] }
    });
  }

  if (query.skills) {
    const parsedSkills = query.skills
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 10);

    for (const rawSkill of parsedSkills) {
      const normalized = normalizeSkillToken(rawSkill);
      andClauses.push({
        skills: {
          some: {
            OR: [
              { normalizedName: normalized },
              { name: { equals: rawSkill, mode: "insensitive" } }
            ]
          }
        }
      });
    }
  }

  if (query.minStipendInr !== undefined) {
    andClauses.push({
      OR: [
        { stipendMax: { gte: query.minStipendInr } },
        { stipendMin: { gte: query.minStipendInr } }
      ]
    });
  }

  if (query.minCtcLpa !== undefined) {
    andClauses.push({
      OR: [
        { ctcMaxLpa: { gte: query.minCtcLpa } },
        { ctcMinLpa: { gte: query.minCtcLpa } }
      ]
    });
  }

  if (query.hasCompensation) {
    andClauses.push({
      OR: [
        { stipendMin: { not: null } },
        { stipendMax: { not: null } },
        { ctcMinLpa: { not: null } },
        { ctcMaxLpa: { not: null } }
      ]
    });
  }

  if (query.postedWithinDays !== undefined) {
    const cutoff = new Date(
      Date.now() - query.postedWithinDays * 24 * 60 * 60 * 1000
    );
    andClauses.push({
      OR: [
        { postedAt: { gte: cutoff } },
        { postedAt: null, createdAt: { gte: cutoff } }
      ]
    });
  }

  const where: Prisma.JobWhereInput = {
    status: query.status,
    ...(query.opportunityType ? { opportunityType: query.opportunityType } : {}),
    ...(query.workMode ? { workMode: query.workMode } : {}),
    ...(query.sourceSlug ? { source: { slug: query.sourceSlug } } : {}),
    ...(query.location
      ? { location: { contains: query.location, mode: "insensitive" } }
      : {}),
    ...(query.gradYear ? { eligibleGradYears: { has: query.gradYear } } : {}),
    ...(query.savedOnly && authUser
      ? { savedBy: { some: { userId: authUser.id } } }
      : {}),
    ...(andClauses.length > 0 ? { AND: andClauses } : {})
  };

  let savedJobIds: Set<string> | undefined;

  if (authUser) {
    const savedRows = await prisma.savedJob.findMany({
      where: { userId: authUser.id },
      select: { jobId: true }
    });
    savedJobIds = new Set(savedRows.map((row) => row.jobId));
  }

  if (query.sort === "relevance" && (query.search || authUser)) {
    const candidates = await prisma.job.findMany({
      where,
      include: jobInclude,
      orderBy: [{ postedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }]
    });

    const matchMap = authUser
      ? (await ensureMatchesForJobs(authUser.id, candidates)).matchByJobId
      : new Map<string, JobMatchSummary>();

    const scored = candidates
      .map((job) => {
        const match = matchMap.get(job.id) ?? null;
        const keywordScore = query.search
          ? computeRelevanceScore(job, query.search, null)
          : 0;
        return {
          job,
          match,
          keywordScore,
          recencyMs: (job.postedAt ?? job.createdAt).getTime()
        };
      })
      .sort((a, b) => {
        if (authUser && a.match && b.match) {
          if (query.search) {
            const eligBonus = (m: JobMatchSummary) =>
              m.eligibilityStatus === "ELIGIBLE"
                ? 25
                : m.eligibilityStatus === "POSSIBLY_ELIGIBLE"
                  ? 10
                  : m.eligibilityStatus === "INELIGIBLE"
                    ? -40
                    : 0;
            const totalA = a.keywordScore + a.match.overallScore * 0.5 + eligBonus(a.match);
            const totalB = b.keywordScore + b.match.overallScore * 0.5 + eligBonus(b.match);
            if (totalB !== totalA) return totalB - totalA;
          } else {
            const eligDiff = compareEligibilityPriority(
              a.match.eligibilityStatus,
              b.match.eligibilityStatus
            );
            if (eligDiff !== 0) return eligDiff;
            if (b.match.overallScore !== a.match.overallScore) {
              return b.match.overallScore - a.match.overallScore;
            }
          }
        } else if (b.keywordScore !== a.keywordScore) {
          return b.keywordScore - a.keywordScore;
        }
        return b.recencyMs - a.recencyMs;
      });

    const total = scored.length;
    const paged = scored.slice(skip, skip + query.limit);

    return {
      items: paged.map(({ job, match }) =>
        serializeJob(job, savedJobIds, match ?? undefined)
      ),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit))
      }
    };
  }

  const [rows, total] = await Promise.all([
    prisma.job.findMany({
      where,
      include: jobInclude,
      orderBy: [
        { postedAt: { sort: "desc", nulls: "last" } },
        { createdAt: "desc" }
      ],
      skip,
      take: query.limit
    }),
    prisma.job.count({ where })
  ]);

  const matchMap = authUser
    ? (await ensureMatchesForJobs(authUser.id, rows)).matchByJobId
    : new Map<string, JobMatchSummary>();

  return {
    items: rows.map((job) =>
      serializeJob(job, savedJobIds, authUser ? matchMap.get(job.id) ?? null : undefined)
    ),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit))
    }
  };
}

export async function getJobByIdentifier(
  identifier: string,
  authUser?: AuthUser | null
): Promise<JobSummary> {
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

  let savedJobIds: Set<string> | undefined;
  let match: JobMatchSummary | undefined;
  if (authUser) {
    const [saved, matchResult] = await Promise.all([
      prisma.savedJob.findUnique({
        where: {
          userId_jobId: {
            userId: authUser.id,
            jobId: job.id
          }
        },
        select: { jobId: true }
      }),
      ensureMatchesForJobs(authUser.id, [job])
    ]);
    savedJobIds = saved ? new Set([saved.jobId]) : new Set();
    match = matchResult.matchByJobId.get(job.id);
  }

  return serializeJob(job, savedJobIds, match);
}

import type { AuthUser, JobSummary, PaginationMeta } from "@likely/shared";
import type { Prisma } from "@prisma/client";
import { getPrismaClient } from "../../config/prisma";
import { NotFoundError, UnauthorizedError } from "../../utils/appError";
import type { ListJobsQuery } from "./jobs.schema";

export const jobInclude = {
  company: {
    select: {
      id: true,
      name: true,
      slug: true,
      websiteUrl: true,
      logoUrl: true,
      industry: true,
      headquarters: true,
      isVerified: true
    }
  },
  skills: {
    select: {
      id: true,
      name: true,
      normalizedName: true,
      isRequired: true
    },
    orderBy: [{ isRequired: "desc" as const }, { name: "asc" as const }]
  }
} satisfies Prisma.JobInclude;

export type JobWithRelations = Prisma.JobGetPayload<{
  include: typeof jobInclude;
}>;

export function serializeJob(
  job: JobWithRelations,
  savedJobIds?: Set<string>
): JobSummary {
  return {
    id: job.id,
    title: job.title,
    slug: job.slug,
    opportunityType: job.opportunityType,
    workMode: job.workMode,
    status: job.status,
    location: job.location,
    isIndiaRemote: job.isIndiaRemote,
    stipendMin: job.stipendMin,
    stipendMax: job.stipendMax,
    ctcMinLpa: job.ctcMinLpa,
    ctcMaxLpa: job.ctcMaxLpa,
    currency: job.currency,
    durationMonths: job.durationMonths,
    minCgpa: job.minCgpa,
    maxActiveBacklogs: job.maxActiveBacklogs,
    eligibleBranches: job.eligibleBranches,
    eligibleDegrees: job.eligibleDegrees,
    eligibleGradYears: job.eligibleGradYears,
    description: job.description,
    eligibilityNotes: job.eligibilityNotes,
    applyUrl: job.applyUrl,
    deadlineAt: job.deadlineAt ? job.deadlineAt.toISOString() : null,
    postedAt: job.postedAt ? job.postedAt.toISOString() : null,
    createdAt: job.createdAt.toISOString(),
    isSaved: savedJobIds ? savedJobIds.has(job.id) : false,
    company: job.company,
    skills: job.skills
  };
}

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
  let studentContext: {
    graduationYear: number | null;
    branch: string | null;
    degree: string | null;
    skills: string[];
    preferredTypes: string[];
    preferredWorkModes: string[];
    preferredLocations: string[];
  } | null = null;

  if (authUser) {
    const [savedRows, userRecord] = await Promise.all([
      prisma.savedJob.findMany({
        where: { userId: authUser.id },
        select: { jobId: true }
      }),
      query.sort === "relevance"
        ? prisma.user.findUnique({
            where: { id: authUser.id },
            select: {
              profile: {
                select: {
                  graduationYear: true,
                  branch: true,
                  degree: true,
                  skills: true
                }
              },
              preference: {
                select: {
                  preferredTypes: true,
                  preferredWorkModes: true,
                  preferredLocations: true
                }
              }
            }
          })
        : Promise.resolve(null)
    ]);

    savedJobIds = new Set(savedRows.map((row) => row.jobId));
    if (userRecord) {
      studentContext = {
        graduationYear: userRecord.profile?.graduationYear ?? null,
        branch: userRecord.profile?.branch ?? null,
        degree: userRecord.profile?.degree ?? null,
        skills: userRecord.profile?.skills ?? [],
        preferredTypes: userRecord.preference?.preferredTypes ?? [],
        preferredWorkModes: userRecord.preference?.preferredWorkModes ?? [],
        preferredLocations: userRecord.preference?.preferredLocations ?? []
      };
    }
  }

  if (query.sort === "relevance" && (query.search || studentContext)) {
    const candidates = await prisma.job.findMany({
      where,
      include: jobInclude,
      orderBy: [{ postedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }]
    });

    const scored = candidates
      .map((job) => ({
        job,
        score: computeRelevanceScore(job, query.search, studentContext),
        recencyMs: (job.postedAt ?? job.createdAt).getTime()
      }))
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return b.recencyMs - a.recencyMs;
      });

    const total = scored.length;
    const paged = scored.slice(skip, skip + query.limit).map((entry) => entry.job);

    return {
      items: paged.map((job) => serializeJob(job, savedJobIds)),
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

  return {
    items: rows.map((job) => serializeJob(job, savedJobIds)),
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
  if (authUser) {
    const saved = await prisma.savedJob.findUnique({
      where: {
        userId_jobId: {
          userId: authUser.id,
          jobId: job.id
        }
      },
      select: { jobId: true }
    });
    savedJobIds = saved ? new Set([saved.jobId]) : new Set();
  }

  return serializeJob(job, savedJobIds);
}

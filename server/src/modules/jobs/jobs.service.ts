import type { JobSummary, PaginationMeta } from "@likely/shared";
import type { Prisma } from "@prisma/client";
import { getPrismaClient } from "../../config/prisma";
import { NotFoundError } from "../../utils/appError";
import type { ListJobsQuery } from "./jobs.schema";

const jobInclude = {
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

type JobWithRelations = Prisma.JobGetPayload<{ include: typeof jobInclude }>;

function serializeJob(job: JobWithRelations): JobSummary {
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
    company: job.company,
    skills: job.skills
  };
}

export async function listActiveJobs(query: ListJobsQuery): Promise<{
  items: JobSummary[];
  meta: PaginationMeta;
}> {
  const prisma = getPrismaClient();
  const skip = (query.page - 1) * query.limit;

  const where: Prisma.JobWhereInput = {
    status: query.status,
    ...(query.opportunityType ? { opportunityType: query.opportunityType } : {}),
    ...(query.workMode ? { workMode: query.workMode } : {}),
    ...(query.sourceSlug
      ? { source: { slug: query.sourceSlug } }
      : {}),
    ...(query.location
      ? { location: { contains: query.location, mode: "insensitive" } }
      : {}),
    ...(query.gradYear
      ? { eligibleGradYears: { has: query.gradYear } }
      : {}),
    ...(query.branch
      ? { eligibleBranches: { has: query.branch.toUpperCase() } }
      : {}),
    ...(query.search
      ? {
          OR: [
            { title: { contains: query.search, mode: "insensitive" } },
            { description: { contains: query.search, mode: "insensitive" } },
            {
              company: {
                name: { contains: query.search, mode: "insensitive" }
              }
            }
          ]
        }
      : {})
  };

  const [rows, total] = await Promise.all([
    prisma.job.findMany({
      where,
      include: jobInclude,
      orderBy: [{ postedAt: "desc" }, { createdAt: "desc" }],
      skip,
      take: query.limit
    }),
    prisma.job.count({ where })
  ]);

  return {
    items: rows.map(serializeJob),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit))
    }
  };
}

export async function getJobByIdentifier(identifier: string): Promise<JobSummary> {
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

  return serializeJob(job);
}

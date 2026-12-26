import {
  detectSourcePlatform,
  sanitizeExternalJobUrl,
  type JobMatchSummary,
  type JobSummary
} from "@likely/shared";
import type { Prisma } from "@prisma/client";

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
  source: {
    select: {
      name: true,
      adapterType: true,
      sourceType: true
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

export type SerializableJob = Omit<
  Prisma.JobGetPayload<{
    include: {
      company: typeof jobInclude.company;
      skills: typeof jobInclude.skills;
    };
  }>,
  "lastVerifiedAt" | "verificationStatus"
> & {
  lastVerifiedAt?: Date | null;
  verificationStatus?: string | null;
  source?: {
    name: string;
    adapterType: string;
    sourceType: string;
  } | null;
};

export function serializeJob(
  job: SerializableJob,
  savedJobIds?: Set<string>,
  match?: JobMatchSummary | null
): JobSummary {
  const validApplicationUrl =
    sanitizeExternalJobUrl(job.applicationUrl) ??
    sanitizeExternalJobUrl(job.applyUrl);
  const validSourceUrl =
    sanitizeExternalJobUrl(job.sourceUrl) ??
    sanitizeExternalJobUrl(job.canonicalUrl);
  const resolvedApplyUrl = validApplicationUrl ?? validSourceUrl ?? "";
  const sourcePlatform = detectSourcePlatform(
    validApplicationUrl ?? validSourceUrl,
    job.sourcePlatform,
    job.source?.adapterType
  );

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
    applyUrl: resolvedApplyUrl,
    applicationUrl: validApplicationUrl,
    originalApplicationUrl: validApplicationUrl,
    sourceUrl: validSourceUrl,
    sourcePlatform,
    sourceType: (job.source?.sourceType as JobSummary["sourceType"]) ?? null,
    sourceName: job.source?.name ?? sourcePlatform ?? null,
    externalJobId: job.externalId ?? null,
    lastVerifiedAt: job.lastVerifiedAt ? job.lastVerifiedAt.toISOString() : null,
    verificationStatus:
      (job.verificationStatus as JobSummary["verificationStatus"]) ?? "INDEXED",
    experienceText: job.eligibilityNotes ?? null,
    deadlineAt: job.deadlineAt ? job.deadlineAt.toISOString() : null,
    postedAt: job.postedAt ? job.postedAt.toISOString() : null,
    createdAt: job.createdAt.toISOString(),
    isSaved: savedJobIds ? savedJobIds.has(job.id) : false,
    company: job.company,
    skills: job.skills,
    ...(match !== undefined ? { match } : {})
  };
}

import crypto from "node:crypto";
import {
  detectSourcePlatform,
  isPermittedFinalJobUrl,
  resolveJobExternalApplicationUrl,
  sanitizeExternalJobUrl,
  type FetchRunSummary,
  type IngestionBatchResult,
  type IngestionLiveStats,
  type JobSourceSummary
} from "@likely/shared";
import type { JobSource, Prisma } from "@prisma/client";
import { getPrismaClient } from "../../config/prisma";
import { AppError, NotFoundError } from "../../utils/appError";
import { enqueueIngestedJobsForAlerts } from "../alerts/alerts.queue";
import { recalculateMatchesForJobs } from "../matching/matching.service";
import { getNativeWorkerStatus } from "./ingestion.worker";
import {
  APPROVED_EXTERNAL_ADAPTERS,
  type IngestBatchBody,
  type ListRunsQuery,
  type NormalizedJobInput,
  type SyncSourcesBody
} from "./ingestion.schema";

const APPROVED_ADAPTER_SET = new Set<string>(APPROVED_EXTERNAL_ADAPTERS);

const TRACKING_QUERY_PARAMS = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "gh_src",
  "lever-source",
  "ref",
  "source"
]);

export function normalizeCanonicalUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl.trim());
  for (const key of Array.from(parsed.searchParams.keys())) {
    if (
      TRACKING_QUERY_PARAMS.has(key.toLowerCase()) ||
      key.toLowerCase().startsWith("utm_")
    ) {
      parsed.searchParams.delete(key);
    }
  }
  parsed.hash = "";
  const pathname = parsed.pathname.replace(/\/+$/, "") || "/";
  parsed.pathname = pathname;
  return parsed.toString();
}

export function normalizeSkillToken(skill: string): string {
  return skill.trim().toLowerCase().replace(/\s+/g, "-");
}

export function computeJobContentHash(item: NormalizedJobInput): string {
  const canonicalPayload = {
    title: item.title,
    location: item.location,
    workMode: item.workMode,
    opportunityType: item.opportunityType,
    applyUrl: item.applyUrl,
    description: item.description,
    stipendMin: item.stipendMin ?? null,
    stipendMax: item.stipendMax ?? null,
    ctcMinLpa: item.ctcMinLpa ?? null,
    ctcMaxLpa: item.ctcMaxLpa ?? null,
    minCgpa: item.minCgpa ?? null,
    maxActiveBacklogs: item.maxActiveBacklogs ?? null,
    eligibleBranches: [...item.eligibleBranches].sort(),
    eligibleDegrees: [...item.eligibleDegrees].sort(),
    eligibleGradYears: [...item.eligibleGradYears].sort((a, b) => a - b),
    skills: item.skills.map(normalizeSkillToken).sort()
  };

  return crypto
    .createHash("sha256")
    .update(JSON.stringify(canonicalPayload))
    .digest("hex");
}

function serializeSource(source: JobSource): JobSourceSummary {
  return {
    id: source.id,
    name: source.name,
    slug: source.slug,
    sourceType: source.sourceType,
    adapterType: source.adapterType,
    baseUrl: source.baseUrl,
    isActive: source.isActive,
    healthStatus: source.healthStatus,
    consecutiveFailures: source.consecutiveFailures,
    lastFetchedAt: source.lastFetchedAt
      ? source.lastFetchedAt.toISOString()
      : null,
    lastSuccessAt: source.lastSuccessAt
      ? source.lastSuccessAt.toISOString()
      : null,
    lastErrorMessage: source.lastErrorMessage,
    rateLimitMs: source.rateLimitMs,
    respectRobotsTxt: source.respectRobotsTxt
  };
}

function serializeFetchRun(
  run: Prisma.FetchRunGetPayload<{
    include: { source: { select: { slug: true; name: true } } };
  }>
): FetchRunSummary {
  return {
    id: run.id,
    sourceId: run.sourceId,
    sourceSlug: run.source.slug,
    sourceName: run.source.name,
    status: run.status,
    startedAt: run.startedAt.toISOString(),
    finishedAt: run.finishedAt ? run.finishedAt.toISOString() : null,
    durationMs: run.durationMs,
    itemsFound: run.itemsFound,
    itemsCreated: run.itemsCreated,
    itemsUpdated: run.itemsUpdated,
    itemsMarkedClosed: run.itemsMarkedClosed,
    itemsSkipped: run.itemsSkipped,
    errorMessage: run.errorMessage
  };
}

async function resolveUniqueJobSlug(
  tx: Prisma.TransactionClient,
  desiredSlug: string
): Promise<string> {
  const existing = await tx.job.findUnique({
    where: { slug: desiredSlug },
    select: { id: true }
  });
  if (!existing) {
    return desiredSlug;
  }

  const suffix = crypto.randomBytes(3).toString("hex");
  return `${desiredSlug.slice(0, 125)}-${suffix}`;
}

function detectChangedFields(
  existing: {
    title: string;
    location: string;
    workMode: string;
    opportunityType: string;
    applyUrl: string;
    description: string;
    stipendMin: number | null;
    stipendMax: number | null;
    ctcMinLpa: number | null;
    ctcMaxLpa: number | null;
    minCgpa: number | null;
    eligibleBranches: string[];
    eligibleDegrees: string[];
    eligibleGradYears: number[];
    skills: Array<{ normalizedName: string }>;
  },
  incoming: NormalizedJobInput
): string[] {
  const changed: string[] = [];

  if (existing.title !== incoming.title) changed.push("title");
  if (existing.location !== incoming.location) changed.push("location");
  if (existing.workMode !== incoming.workMode) changed.push("workMode");
  if (existing.opportunityType !== incoming.opportunityType) {
    changed.push("opportunityType");
  }
  if (existing.applyUrl !== incoming.applyUrl) changed.push("applyUrl");
  if (existing.description !== incoming.description) changed.push("description");
  if (existing.stipendMin !== (incoming.stipendMin ?? null)) {
    changed.push("stipendMin");
  }
  if (existing.stipendMax !== (incoming.stipendMax ?? null)) {
    changed.push("stipendMax");
  }
  if (existing.ctcMinLpa !== (incoming.ctcMinLpa ?? null)) {
    changed.push("ctcMinLpa");
  }
  if (existing.ctcMaxLpa !== (incoming.ctcMaxLpa ?? null)) {
    changed.push("ctcMaxLpa");
  }
  if (existing.minCgpa !== (incoming.minCgpa ?? null)) {
    changed.push("minCgpa");
  }

  const arrayChanged = (a: Array<string | number>, b: Array<string | number>) =>
    JSON.stringify([...a].sort()) !== JSON.stringify([...b].sort());

  if (arrayChanged(existing.eligibleBranches, incoming.eligibleBranches)) {
    changed.push("eligibleBranches");
  }
  if (arrayChanged(existing.eligibleDegrees, incoming.eligibleDegrees)) {
    changed.push("eligibleDegrees");
  }
  if (arrayChanged(existing.eligibleGradYears, incoming.eligibleGradYears)) {
    changed.push("eligibleGradYears");
  }

  const oldSkills = existing.skills.map((s) => s.normalizedName);
  const newSkills = incoming.skills.map(normalizeSkillToken);
  if (arrayChanged(oldSkills, newSkills)) {
    changed.push("skills");
  }

  return changed;
}

export async function syncIngestionSources(
  input: SyncSourcesBody
): Promise<JobSourceSummary[]> {
  const prisma = getPrismaClient();
  const results: JobSourceSummary[] = [];

  for (const src of input.sources) {
    const upserted = await prisma.jobSource.upsert({
      where: { slug: src.slug },
      update: {
        name: src.name,
        sourceType: src.sourceType,
        adapterType: src.adapterType,
        baseUrl: src.baseUrl,
        isActive: src.isActive,
        rateLimitMs: src.rateLimitMs,
        respectRobotsTxt: src.respectRobotsTxt,
        ...(src.config !== undefined
          ? { config: src.config as Prisma.InputJsonValue }
          : {})
      },
      create: {
        name: src.name,
        slug: src.slug,
        sourceType: src.sourceType,
        adapterType: src.adapterType,
        baseUrl: src.baseUrl,
        isActive: src.isActive,
        rateLimitMs: src.rateLimitMs,
        respectRobotsTxt: src.respectRobotsTxt,
        ...(src.config !== undefined
          ? { config: src.config as Prisma.InputJsonValue }
          : {})
      }
    });
    results.push(serializeSource(upserted));
  }

  return results;
}

export async function listIngestionSources(): Promise<JobSourceSummary[]> {
  const prisma = getPrismaClient();
  const sources = await prisma.jobSource.findMany({
    orderBy: [{ isActive: "desc" }, { name: "asc" }]
  });
  return sources.map(serializeSource);
}

export async function listIngestionRuns(
  query: ListRunsQuery
): Promise<FetchRunSummary[]> {
  const prisma = getPrismaClient();
  const runs = await prisma.fetchRun.findMany({
    where: query.sourceSlug
      ? {
          source: { slug: query.sourceSlug }
        }
      : undefined,
    include: {
      source: {
        select: { slug: true, name: true }
      }
    },
    orderBy: { startedAt: "desc" },
    take: query.limit
  });

  return runs.map(serializeFetchRun);
}

export async function processIngestionBatch(
  input: IngestBatchBody
): Promise<IngestionBatchResult> {
  const prisma = getPrismaClient();
  const now = new Date();

  const source = await prisma.jobSource.findUnique({
    where: { slug: input.sourceSlug }
  });

  if (!source) {
    throw new NotFoundError(
      `JobSource '${input.sourceSlug}' is not registered`
    );
  }

  if (
    !APPROVED_ADAPTER_SET.has(source.adapterType) &&
    source.sourceType !== "MANUAL"
  ) {
    throw new AppError(
      `Source '${source.slug}' uses unapproved adapter '${source.adapterType}'. Only LinkedIn, Company Career Pages, Wellfound, Greenhouse, and Workday are permitted.`,
      { statusCode: 400, code: "UNAPPROVED_SOURCE" }
    );
  }

  if (input.status === "FAILED") {
    const nextFailures = source.consecutiveFailures + 1;
    const nextHealth = nextFailures >= 3 ? "FAILING" : "DEGRADED";

    const [updatedSource, failedRun] = await prisma.$transaction([
      prisma.jobSource.update({
        where: { id: source.id },
        data: {
          lastFetchedAt: now,
          consecutiveFailures: nextFailures,
          healthStatus: nextHealth,
          lastErrorMessage: input.errorMessage ?? "Ingestion fetch failed"
        }
      }),
      prisma.fetchRun.create({
        data: {
          sourceId: source.id,
          status: "FAILED",
          startedAt: now,
          finishedAt: now,
          durationMs: input.durationMs ?? null,
          itemsFound: 0,
          itemsCreated: 0,
          itemsUpdated: 0,
          itemsMarkedClosed: 0,
          itemsSkipped: 0,
          errorMessage: input.errorMessage ?? "Ingestion fetch failed",
          metadata: (input.metadata ?? {}) as Prisma.InputJsonValue
        },
        include: {
          source: { select: { slug: true, name: true } }
        }
      })
    ]);

    return {
      source: serializeSource(updatedSource),
      fetchRun: serializeFetchRun(failedRun)
    };
  }

  let itemsCreated = 0;
  let itemsUpdated = 0;
  let itemsMarkedClosed = 0;
  let itemsSkipped = 0;

  const changedJobIds: string[] = [];
  const newlyCreatedJobIds: string[] = [];
  const seenExternalIds = new Set<string>();
  const seenCanonicalUrls = new Set<string>();

  const result = await prisma.$transaction(async (tx) => {
    for (const rawItem of input.items) {
      const normalizedUrl = normalizeCanonicalUrl(rawItem.canonicalUrl);
      const contentHash =
        rawItem.contentHash || computeJobContentHash(rawItem);

      seenExternalIds.add(rawItem.externalId);
      seenCanonicalUrls.add(normalizedUrl);

      // 1. Check same-source externalId match
      let existingJob = await tx.job.findUnique({
        where: {
          sourceId_externalId: {
            sourceId: source.id,
            externalId: rawItem.externalId
          }
        },
        include: {
          skills: { select: { normalizedName: true } }
        }
      });

      // 2. Canonical URL comparison across sources to avoid cross-source duplicates
      if (!existingJob) {
        const matchedByUrl = await tx.job.findFirst({
          where: { canonicalUrl: normalizedUrl },
          include: {
            skills: { select: { normalizedName: true } }
          }
        });

        if (matchedByUrl) {
          if (matchedByUrl.sourceId && matchedByUrl.sourceId !== source.id) {
            await tx.job.update({
              where: { id: matchedByUrl.id },
              data: { lastSeenAt: now }
            });
            itemsSkipped += 1;
            continue;
          }
          existingJob = matchedByUrl;
        }
      }

      const company = await tx.company.upsert({
        where: { slug: rawItem.companySlug },
        update: {
          name: rawItem.companyName,
          ...(rawItem.companyWebsiteUrl
            ? { websiteUrl: rawItem.companyWebsiteUrl }
            : {})
        },
        create: {
          name: rawItem.companyName,
          slug: rawItem.companySlug,
          websiteUrl: rawItem.companyWebsiteUrl ?? null,
          isVerified: true
        }
      });

      const skillRecords = rawItem.skills
        .map((skill) => ({
          name: skill.trim(),
          normalizedName: normalizeSkillToken(skill),
          isRequired: true
        }))
        .filter(
          (skill, idx, arr) =>
            skill.name.length > 0 &&
            arr.findIndex((s) => s.normalizedName === skill.normalizedName) ===
              idx
        );

      const validAppUrl =
        sanitizeExternalJobUrl(rawItem.originalApplicationUrl) ??
        sanitizeExternalJobUrl(rawItem.applicationUrl) ??
        sanitizeExternalJobUrl(rawItem.applyUrl);
      const validSrcUrl =
        sanitizeExternalJobUrl(rawItem.sourceUrl) ??
        sanitizeExternalJobUrl(normalizedUrl);
      const isAlreadyExpired = rawItem.deadlineAt
        ? new Date(rawItem.deadlineAt).getTime() <= now.getTime()
        : false;

      if (
        !rawItem.companyName.trim() ||
        !validAppUrl ||
        !validSrcUrl ||
        !isPermittedFinalJobUrl(validAppUrl) ||
        !isPermittedFinalJobUrl(validSrcUrl) ||
        isAlreadyExpired
      ) {
        itemsSkipped += 1;
        continue;
      }

      const resolvedPlatform = detectSourcePlatform(
        validAppUrl ?? validSrcUrl,
        rawItem.sourcePlatform,
        source.adapterType
      );

      if (!existingJob) {
        const uniqueSlug = await resolveUniqueJobSlug(tx, rawItem.slug);
        const created = await tx.job.create({
          data: {
            title: rawItem.title,
            slug: uniqueSlug,
            companyId: company.id,
            sourceId: source.id,
            externalId: rawItem.externalId,
            canonicalUrl: normalizedUrl,
            applyUrl: rawItem.applyUrl,
            applicationUrl: validAppUrl,
            sourceUrl: validSrcUrl,
            sourcePlatform: resolvedPlatform,
            opportunityType: rawItem.opportunityType,
            workMode: rawItem.workMode,
            status: "ACTIVE",
            location: rawItem.location,
            isIndiaRemote: rawItem.isIndiaRemote,
            stipendMin: rawItem.stipendMin ?? null,
            stipendMax: rawItem.stipendMax ?? null,
            ctcMinLpa: rawItem.ctcMinLpa ?? null,
            ctcMaxLpa: rawItem.ctcMaxLpa ?? null,
            durationMonths: rawItem.durationMonths ?? null,
            minCgpa: rawItem.minCgpa ?? null,
            maxActiveBacklogs: rawItem.maxActiveBacklogs ?? null,
            eligibleBranches: rawItem.eligibleBranches,
            eligibleDegrees: rawItem.eligibleDegrees,
            eligibleGradYears: rawItem.eligibleGradYears,
            description: rawItem.description,
            eligibilityNotes: rawItem.eligibilityNotes ?? null,
            contentHash,
            lastSeenAt: now,
            lastVerifiedAt: rawItem.lastVerifiedAt
              ? new Date(rawItem.lastVerifiedAt)
              : null,
            verificationStatus: rawItem.verificationStatus ?? "INDEXED",
            missingRunCount: 0,
            postedAt: rawItem.postedAt ? new Date(rawItem.postedAt) : now,
            deadlineAt: rawItem.deadlineAt
              ? new Date(rawItem.deadlineAt)
              : null,
            skills: {
              create: skillRecords
            }
          }
        });

        await tx.jobHistory.create({
          data: {
            jobId: created.id,
            action: "CREATED",
            changedFields: ["status"],
            reason: `Ingested from ${source.slug}`
          }
        });

        itemsCreated += 1;
        changedJobIds.push(created.id);
        newlyCreatedJobIds.push(created.id);
        continue;
      }

      const wasClosed =
        existingJob.status === "POSSIBLY_CLOSED" ||
        existingJob.status === "EXPIRED";
      const hasHashChanged = existingJob.contentHash !== contentHash;

      if (!hasHashChanged && !wasClosed) {
        await tx.job.update({
          where: { id: existingJob.id },
          data: {
            lastSeenAt: now,
            ...(rawItem.lastVerifiedAt
              ? { lastVerifiedAt: new Date(rawItem.lastVerifiedAt) }
              : {}),
            ...(rawItem.verificationStatus
              ? { verificationStatus: rawItem.verificationStatus }
              : {}),
            missingRunCount: 0
          }
        });
        continue;
      }

      const changedFields = detectChangedFields(existingJob, rawItem);

      await tx.job.update({
        where: { id: existingJob.id },
        data: {
          title: rawItem.title,
          companyId: company.id,
          externalId: rawItem.externalId,
          canonicalUrl: normalizedUrl,
          applyUrl: rawItem.applyUrl,
          applicationUrl: validAppUrl,
          sourceUrl: validSrcUrl,
          sourcePlatform: resolvedPlatform,
          opportunityType: rawItem.opportunityType,
          workMode: rawItem.workMode,
          status: "ACTIVE",
          location: rawItem.location,
          isIndiaRemote: rawItem.isIndiaRemote,
          stipendMin: rawItem.stipendMin ?? null,
          stipendMax: rawItem.stipendMax ?? null,
          ctcMinLpa: rawItem.ctcMinLpa ?? null,
          ctcMaxLpa: rawItem.ctcMaxLpa ?? null,
          durationMonths: rawItem.durationMonths ?? null,
          minCgpa: rawItem.minCgpa ?? null,
          maxActiveBacklogs: rawItem.maxActiveBacklogs ?? null,
          eligibleBranches: rawItem.eligibleBranches,
          eligibleDegrees: rawItem.eligibleDegrees,
          eligibleGradYears: rawItem.eligibleGradYears,
          description: rawItem.description,
          eligibilityNotes: rawItem.eligibilityNotes ?? null,
          contentHash,
          lastSeenAt: now,
          missingRunCount: 0,
          closedAt: null,
          postedAt: rawItem.postedAt
            ? new Date(rawItem.postedAt)
            : existingJob.postedAt,
          deadlineAt: rawItem.deadlineAt
            ? new Date(rawItem.deadlineAt)
            : existingJob.deadlineAt,
          skills: {
            deleteMany: {},
            create: skillRecords
          }
        }
      });

      await tx.jobHistory.create({
        data: {
          jobId: existingJob.id,
          action: wasClosed ? "REOPENED" : "UPDATED",
          changedFields: wasClosed
            ? ["status", ...changedFields]
            : changedFields,
          previousSnapshot: {
            status: existingJob.status,
            title: existingJob.title,
            location: existingJob.location,
            contentHash: existingJob.contentHash
          } as Prisma.InputJsonValue,
          reason: wasClosed
            ? `Listing reappeared on ${source.slug}`
            : `Detected field updates on ${source.slug}`
        }
      });

      itemsUpdated += 1;
      changedJobIds.push(existingJob.id);
    }

    // Mark disappeared ACTIVE listings from this source as POSSIBLY_CLOSED
    if (input.isFullSnapshot) {
      const activeJobsForSource = await tx.job.findMany({
        where: {
          sourceId: source.id,
          status: "ACTIVE"
        },
        select: {
          id: true,
          externalId: true,
          canonicalUrl: true,
          title: true
        }
      });

      for (const activeJob of activeJobsForSource) {
        const stillSeenByExternalId =
          activeJob.externalId !== null &&
          seenExternalIds.has(activeJob.externalId);
        const stillSeenByUrl = seenCanonicalUrls.has(
          normalizeCanonicalUrl(activeJob.canonicalUrl)
        );

        if (!stillSeenByExternalId && !stillSeenByUrl) {
          await tx.job.update({
            where: { id: activeJob.id },
            data: {
              status: "POSSIBLY_CLOSED",
              missingRunCount: { increment: 1 },
              closedAt: now
            }
          });

          await tx.jobHistory.create({
            data: {
              jobId: activeJob.id,
              action: "MARKED_POSSIBLY_CLOSED",
              changedFields: ["status"],
              previousSnapshot: {
                status: "ACTIVE",
                title: activeJob.title
              } as Prisma.InputJsonValue,
              reason: `Listing no longer present in full snapshot from ${source.slug}`
            }
          });

          itemsMarkedClosed += 1;
          changedJobIds.push(activeJob.id);
        }
      }
    }

    // Mark expired ACTIVE jobs whose deadline has passed
    const expiredActiveJobs = await tx.job.findMany({
      where: {
        status: "ACTIVE",
        deadlineAt: { lte: now }
      },
      select: { id: true, title: true }
    });

    for (const expJob of expiredActiveJobs) {
      await tx.job.update({
        where: { id: expJob.id },
        data: { status: "EXPIRED", closedAt: now }
      });
      await tx.jobHistory.create({
        data: {
          jobId: expJob.id,
          action: "EXPIRED",
          changedFields: ["status"],
          previousSnapshot: {
            status: "ACTIVE",
            title: expJob.title
          } as Prisma.InputJsonValue,
          reason: "Application deadline passed"
        }
      });
      changedJobIds.push(expJob.id);
    }

    const updatedSource = await tx.jobSource.update({
      where: { id: source.id },
      data: {
        lastFetchedAt: now,
        lastSuccessAt: now,
        consecutiveFailures: 0,
        healthStatus: "HEALTHY",
        lastErrorMessage: null
      }
    });

    const fetchRun = await tx.fetchRun.create({
      data: {
        sourceId: source.id,
        status: "COMPLETED",
        startedAt: now,
        finishedAt: now,
        durationMs: input.durationMs ?? null,
        itemsFound: input.items.length,
        itemsCreated,
        itemsUpdated,
        itemsMarkedClosed,
        itemsSkipped,
        metadata: (input.metadata ?? {}) as Prisma.InputJsonValue
      },
      include: {
        source: { select: { slug: true, name: true } }
      }
    });

    return {
      source: serializeSource(updatedSource),
      fetchRun: serializeFetchRun(fetchRun)
    };
  });

  await recalculateMatchesForJobs(changedJobIds);
  await enqueueIngestedJobsForAlerts(newlyCreatedJobIds);

  return result;
}

export async function getLiveIngestionStats(): Promise<IngestionLiveStats> {
  const prisma = getPrismaClient();
  const now = new Date();
  const startOfTodayUtc = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  );

  const [
    activeCandidates,
    jobsDiscoveredToday,
    expiredOrClosedJobs,
    lastSuccessfulRun,
    sources
  ] = await Promise.all([
    prisma.job.findMany({
      where: {
        status: "ACTIVE",
        needsReview: false,
        OR: [{ deadlineAt: null }, { deadlineAt: { gt: now } }]
      },
      select: {
        id: true,
        opportunityType: true,
        applyUrl: true,
        applicationUrl: true,
        sourceUrl: true,
        canonicalUrl: true,
        sourcePlatform: true,
        company: { select: { name: true } },
        source: { select: { adapterType: true } }
      }
    }),
    prisma.job.count({
      where: {
        status: "ACTIVE",
        needsReview: false,
        createdAt: { gte: startOfTodayUtc }
      }
    }),
    prisma.job.count({
      where: {
        status: { in: ["POSSIBLY_CLOSED", "EXPIRED"] }
      }
    }),
    prisma.fetchRun.findFirst({
      where: { status: "COMPLETED" },
      orderBy: { finishedAt: "desc" },
      select: { finishedAt: true, startedAt: true }
    }),
    prisma.jobSource.findMany({
      orderBy: [{ consecutiveFailures: "desc" }, { name: "asc" }]
    })
  ]);

  let openVerifiedJobs = 0;
  let openInternships = 0;
  let openFresherJobs = 0;
  const countsBySource = {
    linkedin: 0,
    companyCareers: 0,
    wellfound: 0,
    greenhouse: 0,
    workday: 0
  };

  for (const job of activeCandidates) {
    if (!job.company.name.trim()) continue;
    const resolved = resolveJobExternalApplicationUrl({
      applicationUrl: job.applicationUrl,
      applyUrl: job.applyUrl,
      sourceUrl: job.sourceUrl ?? job.canonicalUrl
    });
    if (!resolved.url) continue;

    openVerifiedJobs += 1;
    if (job.opportunityType === "INTERNSHIP") {
      openInternships += 1;
    } else {
      openFresherJobs += 1;
    }

    const adapter = (job.source?.adapterType ?? "").toLowerCase();
    const platform = (job.sourcePlatform ?? "").toLowerCase();

    if (adapter === "linkedin" || platform.includes("linkedin")) {
      countsBySource.linkedin += 1;
    } else if (adapter === "wellfound" || platform.includes("wellfound")) {
      countsBySource.wellfound += 1;
    } else if (adapter === "greenhouse" || platform.includes("greenhouse")) {
      countsBySource.greenhouse += 1;
    } else if (adapter === "workday" || platform.includes("workday")) {
      countsBySource.workday += 1;
    } else if (
      adapter === "generic_careers" ||
      adapter === "company_careers" ||
      platform.includes("company website")
    ) {
      countsBySource.companyCareers += 1;
    }
  }

  const latestSourceSuccess = sources
    .map((s) => s.lastSuccessAt)
    .filter((d): d is Date => d instanceof Date)
    .sort((a, b) => b.getTime() - a.getTime())[0];

  const lastRunSuccess =
    lastSuccessfulRun?.finishedAt ?? lastSuccessfulRun?.startedAt ?? null;

  const lastSuccessfulSyncAt =
    latestSourceSuccess && lastRunSuccess
      ? new Date(
          Math.max(latestSourceSuccess.getTime(), lastRunSuccess.getTime())
        ).toISOString()
      : (latestSourceSuccess ?? lastRunSuccess)?.toISOString() ?? null;

  const sourceErrors = sources
    .filter(
      (s) =>
        Boolean(s.lastErrorMessage) ||
        s.consecutiveFailures > 0 ||
        s.healthStatus === "DEGRADED" ||
        s.healthStatus === "FAILING"
    )
    .map((s) => ({
      sourceId: s.id,
      sourceSlug: s.slug,
      sourceName: s.name,
      adapterType: s.adapterType,
      healthStatus: s.healthStatus,
      consecutiveFailures: s.consecutiveFailures,
      lastErrorMessage: s.lastErrorMessage,
      lastFetchedAt: s.lastFetchedAt ? s.lastFetchedAt.toISOString() : null,
      lastSuccessAt: s.lastSuccessAt ? s.lastSuccessAt.toISOString() : null
    }));

  const nativeWorker = await getNativeWorkerStatus();

  return {
    openVerifiedJobs,
    openInternships,
    openFresherJobs,
    countsBySource,
    jobsDiscoveredToday,
    expiredOrClosedJobs,
    lastSuccessfulSyncAt,
    sourceErrors,
    nativeWorker
  };
}

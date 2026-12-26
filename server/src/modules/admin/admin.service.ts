import { spawn } from "node:child_process";
import type {
  AdminAuditLogSummary,
  AdminFetchRunSummary,
  AdminJobInspectionSummary,
  AdminNotificationChannelStat,
  AdminNotificationStats,
  AdminOverviewStats,
  AdminQueueStatus,
  AdminSourceSummary,
  DeliveryStatus,
  NotificationChannel,
  PaginationMeta,
  RetrySourceResponse,
  SourceHealthStatus
} from "@likely/shared";
import type { Prisma } from "@prisma/client";
import { getEnv } from "../../config/env";
import { getPrismaClient } from "../../config/prisma";
import { getOrCreateQueue, QUEUE_NAMES } from "../../services/queue";
import { AppError, NotFoundError } from "../../utils/appError";
import { isNotificationWorkerRunning } from "../alerts/alerts.queue";
import { defaultCheckRedis } from "../health/health.service";
import { getLiveIngestionStats } from "../ingestion/ingestion.service";
import {
  getNativeWorkerStatus,
  runNativeIngestionCycle
} from "../ingestion/ingestion.worker";
import { recalculateMatchesForJobs } from "../matching/matching.service";
import { redactSensitiveJson } from "./admin.sanitizer";
import type {
  ListAdminAuditLogsQuery,
  ListAdminFetchRunsQuery,
  ListAdminJobsQuery,
  ReviewAdminJobBody,
  UpdateAdminSourceBody
} from "./admin.schema";

export type SourceRetryExecutor = (source: {
  id: string;
  slug: string;
  name: string;
  adapterType: string;
}) => Promise<{
  mode: "queued" | "executed";
  message: string;
  fetchRun?: AdminFetchRunSummary | null;
}>;

let customRetryExecutor: SourceRetryExecutor | null = null;

export function setSourceRetryExecutorForTests(
  executor: SourceRetryExecutor | null
): void {
  customRetryExecutor = executor;
}

function serializeAdminSource(
  row: {
    id: string;
    name: string;
    slug: string;
    sourceType: AdminSourceSummary["sourceType"];
    adapterType: string;
    baseUrl: string;
    isActive: boolean;
    healthStatus: SourceHealthStatus;
    consecutiveFailures: number;
    lastFetchedAt: Date | null;
    lastSuccessAt: Date | null;
    lastErrorMessage: string | null;
    rateLimitMs: number;
    respectRobotsTxt: boolean;
    config: Prisma.JsonValue | null;
    createdAt: Date;
    updatedAt: Date;
  },
  counts: {
    activeJobCount: number;
    totalJobCount: number;
    failedRunsCount: number;
  }
): AdminSourceSummary {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    sourceType: row.sourceType,
    adapterType: row.adapterType,
    baseUrl: row.baseUrl,
    isActive: row.isActive,
    healthStatus: row.healthStatus,
    consecutiveFailures: row.consecutiveFailures,
    lastFetchedAt: row.lastFetchedAt ? row.lastFetchedAt.toISOString() : null,
    lastSuccessAt: row.lastSuccessAt ? row.lastSuccessAt.toISOString() : null,
    lastErrorMessage: row.lastErrorMessage,
    rateLimitMs: row.rateLimitMs,
    respectRobotsTxt: row.respectRobotsTxt,
    safeConfig: redactSensitiveJson(row.config),
    activeJobCount: counts.activeJobCount,
    totalJobCount: counts.totalJobCount,
    failedRunsCount: counts.failedRunsCount,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  };
}

function serializeAdminFetchRun(
  run: Prisma.FetchRunGetPayload<{
    include: { source: { select: { slug: true; name: true } } };
  }>
): AdminFetchRunSummary {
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
    errorMessage: run.errorMessage,
    metadata: redactSensitiveJson(run.metadata)
  };
}

async function readQueueStatusesSafely(
  redisStatus: string
): Promise<AdminQueueStatus[]> {
  const names = [
    QUEUE_NAMES.JOB_INGESTION,
    QUEUE_NAMES.NOTIFICATION_DISPATCH,
    QUEUE_NAMES.RESUME_MATCHING
  ];

  if (redisStatus !== "up") {
    return names.map((name) => ({
      name,
      waiting: 0,
      active: 0,
      completed: 0,
      failed: 0,
      delayed: 0
    }));
  }

  const statuses: AdminQueueStatus[] = [];
  for (const name of names) {
    try {
      const queue = getOrCreateQueue(name);
      if (!queue) {
        statuses.push({
          name,
          waiting: 0,
          active: 0,
          completed: 0,
          failed: 0,
          delayed: 0
        });
        continue;
      }

      const counts = await Promise.race([
        queue.getJobCounts("waiting", "active", "completed", "failed", "delayed"),
        new Promise<Record<string, number>>((_, reject) =>
          setTimeout(() => reject(new Error("Queue inspection timeout")), 800)
        )
      ]);

      statuses.push({
        name,
        waiting: counts.waiting ?? 0,
        active: counts.active ?? 0,
        completed: counts.completed ?? 0,
        failed: counts.failed ?? 0,
        delayed: counts.delayed ?? 0
      });
    } catch {
      statuses.push({
        name,
        waiting: 0,
        active: 0,
        completed: 0,
        failed: 0,
        delayed: 0
      });
    }
  }

  return statuses;
}

export async function getAdminOverviewStats(): Promise<AdminOverviewStats> {
  const prisma = getPrismaClient();
  const now = new Date();
  const startOfTodayUtc = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  );
  const last24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);

  const [
    jobStatusGroups,
    jobsDiscoveredToday,
    jobsDiscoveredLast24h,
    flaggedForReviewCount,
    duplicateTotals,
    duplicateToday,
    sourceGroups,
    activeSourceCounts,
    failedRunsLast24h,
    activeFetchRuns,
    lastFetchRun,
    totalNotifications,
    last24hNotifications,
    unreadNotifications,
    deliveryStatusGroups,
    deliveryChannelStatusGroups,
    redisHealth
  ] = await Promise.all([
    prisma.job.groupBy({ by: ["status"], _count: { id: true } }),
    prisma.job.count({ where: { createdAt: { gte: startOfTodayUtc } } }),
    prisma.job.count({ where: { createdAt: { gte: last24h } } }),
    prisma.job.count({ where: { needsReview: true } }),
    prisma.fetchRun.aggregate({ _sum: { itemsSkipped: true } }),
    prisma.fetchRun.aggregate({
      where: { startedAt: { gte: startOfTodayUtc } },
      _sum: { itemsSkipped: true }
    }),
    prisma.jobSource.groupBy({ by: ["healthStatus"], _count: { id: true } }),
    prisma.jobSource.groupBy({ by: ["isActive"], _count: { id: true } }),
    prisma.fetchRun.count({
      where: { status: "FAILED", startedAt: { gte: last24h } }
    }),
    prisma.fetchRun.count({ where: { status: "RUNNING" } }),
    prisma.fetchRun.findFirst({
      orderBy: { startedAt: "desc" },
      select: { startedAt: true }
    }),
    prisma.notification.count(),
    prisma.notification.count({ where: { createdAt: { gte: last24h } } }),
    prisma.notification.count({ where: { isRead: false } }),
    prisma.notificationDelivery.groupBy({ by: ["status"], _count: { id: true } }),
    prisma.notificationDelivery.groupBy({
      by: ["channel", "status"],
      _count: { id: true }
    }),
    defaultCheckRedis()
  ]);

  let totalJobs = 0;
  let activeJobs = 0;
  let possiblyClosedJobs = 0;
  let expiredJobs = 0;
  let archivedJobs = 0;

  for (const grp of jobStatusGroups) {
    totalJobs += grp._count.id;
    if (grp.status === "ACTIVE") activeJobs = grp._count.id;
    else if (grp.status === "POSSIBLY_CLOSED") possiblyClosedJobs = grp._count.id;
    else if (grp.status === "EXPIRED") expiredJobs = grp._count.id;
    else if (grp.status === "ARCHIVED") archivedJobs = grp._count.id;
  }

  const sourceHealthCounts: Record<SourceHealthStatus, number> = {
    UNKNOWN: 0,
    HEALTHY: 0,
    DEGRADED: 0,
    FAILING: 0
  };
  for (const grp of sourceGroups) {
    sourceHealthCounts[grp.healthStatus] = grp._count.id;
  }

  let activeSourcesCount = 0;
  let disabledSourcesCount = 0;
  for (const grp of activeSourceCounts) {
    if (grp.isActive) activeSourcesCount = grp._count.id;
    else disabledSourcesCount = grp._count.id;
  }

  const deliveriesByStatus: Record<DeliveryStatus, number> = {
    PENDING: 0,
    SENT: 0,
    FAILED: 0,
    SKIPPED: 0,
    RATE_LIMITED: 0
  };
  for (const grp of deliveryStatusGroups) {
    deliveriesByStatus[grp.status] = grp._count.id;
  }

  const emptyChannelStat = (): AdminNotificationChannelStat => ({
    sent: 0,
    failed: 0,
    pending: 0,
    skipped: 0
  });
  const deliveriesByChannel: Record<
    NotificationChannel,
    AdminNotificationChannelStat
  > = {
    IN_APP: emptyChannelStat(),
    EMAIL: emptyChannelStat(),
    TELEGRAM: emptyChannelStat()
  };

  for (const grp of deliveryChannelStatusGroups) {
    const bucket = deliveriesByChannel[grp.channel];
    if (!bucket) continue;
    if (grp.status === "SENT") bucket.sent += grp._count.id;
    else if (grp.status === "FAILED") bucket.failed += grp._count.id;
    else if (grp.status === "PENDING") bucket.pending += grp._count.id;
    else bucket.skipped += grp._count.id;
  }

  const notificationStats: AdminNotificationStats = {
    totalNotifications,
    last24hNotifications,
    unreadNotifications,
    deliveriesByStatus,
    deliveriesByChannel
  };

  const queues = await readQueueStatusesSafely(redisHealth.status);
  const liveIngestionStats = await getLiveIngestionStats();

  return {
    totalJobs,
    activeJobs,
    possiblyClosedJobs,
    expiredJobs,
    archivedJobs,
    jobsDiscoveredToday,
    jobsDiscoveredLast24h,
    duplicateCountTotal: duplicateTotals._sum.itemsSkipped ?? 0,
    duplicateCountToday: duplicateToday._sum.itemsSkipped ?? 0,
    flaggedForReviewCount,
    sourceHealthCounts,
    activeSourcesCount,
    disabledSourcesCount,
    failedRunsLast24h,
    liveIngestionStats,
    workerStatus: {
      redisStatus: redisHealth.status,
      redisLatencyMs: redisHealth.latencyMs,
      notificationWorkerRunning: isNotificationWorkerRunning(),
      activeFetchRuns,
      lastFetchAt: lastFetchRun ? lastFetchRun.startedAt.toISOString() : null,
      queues
    },
    notificationStats
  };
}

export async function listAdminSources(): Promise<AdminSourceSummary[]> {
  const prisma = getPrismaClient();

  const [sources, allJobCounts, activeJobCounts, failedRunCounts] =
    await Promise.all([
      prisma.jobSource.findMany({ orderBy: { name: "asc" } }),
      prisma.job.groupBy({
        by: ["sourceId"],
        where: { sourceId: { not: null } },
        _count: { id: true }
      }),
      prisma.job.groupBy({
        by: ["sourceId"],
        where: { sourceId: { not: null }, status: "ACTIVE" },
        _count: { id: true }
      }),
      prisma.fetchRun.groupBy({
        by: ["sourceId"],
        where: { status: "FAILED" },
        _count: { id: true }
      })
    ]);

  const totalMap = new Map(
    allJobCounts.map((r) => [r.sourceId ?? "", r._count.id])
  );
  const activeMap = new Map(
    activeJobCounts.map((r) => [r.sourceId ?? "", r._count.id])
  );
  const failedMap = new Map(
    failedRunCounts.map((r) => [r.sourceId, r._count.id])
  );

  return sources.map((source) =>
    serializeAdminSource(source, {
      totalJobCount: totalMap.get(source.id) ?? 0,
      activeJobCount: activeMap.get(source.id) ?? 0,
      failedRunsCount: failedMap.get(source.id) ?? 0
    })
  );
}

export async function updateAdminSource(
  adminUserId: string,
  sourceId: string,
  input: UpdateAdminSourceBody
): Promise<AdminSourceSummary> {
  const prisma = getPrismaClient();

  const existing = await prisma.jobSource.findUnique({
    where: { id: sourceId }
  });

  if (!existing) {
    throw new NotFoundError(`JobSource '${sourceId}' was not found`);
  }

  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.jobSource.update({
      where: { id: existing.id },
      data: {
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.rateLimitMs !== undefined
          ? { rateLimitMs: input.rateLimitMs }
          : {})
      }
    });

    const action =
      input.isActive !== undefined && input.isActive !== existing.isActive
        ? input.isActive
          ? "SOURCE_ENABLED"
          : "SOURCE_DISABLED"
        : "SOURCE_CONFIG_UPDATED";

    await tx.adminAuditLog.create({
      data: {
        adminUserId,
        action,
        targetType: "JobSource",
        targetId: existing.id,
        summary:
          input.reason ||
          `${action === "SOURCE_ENABLED" ? "Enabled" : action === "SOURCE_DISABLED" ? "Disabled" : "Updated"} source "${existing.name}" (${existing.slug}).`,
        previousState: {
          isActive: existing.isActive,
          rateLimitMs: existing.rateLimitMs
        },
        newState: {
          isActive: row.isActive,
          rateLimitMs: row.rateLimitMs
        }
      }
    });

    return row;
  });

  const [totalJobCount, activeJobCount, failedRunsCount] = await Promise.all([
    prisma.job.count({ where: { sourceId: updated.id } }),
    prisma.job.count({ where: { sourceId: updated.id, status: "ACTIVE" } }),
    prisma.fetchRun.count({
      where: { sourceId: updated.id, status: "FAILED" }
    })
  ]);

  return serializeAdminSource(updated, {
    totalJobCount,
    activeJobCount,
    failedRunsCount
  });
}

export async function retryAdminSource(
  adminUserId: string,
  sourceId: string
): Promise<RetrySourceResponse> {
  const prisma = getPrismaClient();
  const env = getEnv();

  const source = await prisma.jobSource.findUnique({
    where: { id: sourceId }
  });

  if (!source) {
    throw new NotFoundError(`JobSource '${sourceId}' was not found`);
  }

  if (!source.isActive) {
    throw new AppError(
      `Source "${source.name}" is disabled; enable it before retrying.`,
      { statusCode: 400, code: "SOURCE_DISABLED" }
    );
  }

  let execResult: {
    mode: "queued" | "executed";
    message: string;
    fetchRun?: AdminFetchRunSummary | null;
  };

  if (customRetryExecutor) {
    execResult = await customRetryExecutor({
      id: source.id,
      slug: source.slug,
      name: source.name,
      adapterType: source.adapterType
    });
  } else {
    const queue = getOrCreateQueue(QUEUE_NAMES.JOB_INGESTION);
    if (queue) {
      await queue.add(
        "retry-source",
        {
          sourceId: source.id,
          sourceSlug: source.slug,
          triggeredBy: adminUserId
        },
        {
          attempts: 3,
          backoff: { type: "exponential", delay: 1000 },
          removeOnComplete: 50,
          removeOnFail: 50
        }
      );
    }

    if (env.NODE_ENV !== "test") {
      try {
        const child = spawn(
          env.PYTHON_EXECUTABLE,
          ["-m", "ingestion.runner", "--source", source.slug],
          { detached: true, stdio: "ignore" }
        );
        child.unref();
      } catch {
        // Queue job remains logged cleanly even if Python isn't spawned synchronously
      }
    }

    execResult = {
      mode: "queued",
      message: `Queued manual retry for source "${source.name}" (${source.slug}).`,
      fetchRun: null
    };
  }

  await prisma.adminAuditLog.create({
    data: {
      adminUserId,
      action: "SOURCE_RETRY_TRIGGERED",
      targetType: "JobSource",
      targetId: source.id,
      summary: execResult.message,
      previousState: {
        healthStatus: source.healthStatus,
        consecutiveFailures: source.consecutiveFailures
      },
      newState: {
        mode: execResult.mode
      }
    }
  });

  const refreshed = await prisma.jobSource.findUniqueOrThrow({
    where: { id: source.id }
  });

  const [totalJobCount, activeJobCount, failedRunsCount] = await Promise.all([
    prisma.job.count({ where: { sourceId: refreshed.id } }),
    prisma.job.count({ where: { sourceId: refreshed.id, status: "ACTIVE" } }),
    prisma.fetchRun.count({
      where: { sourceId: refreshed.id, status: "FAILED" }
    })
  ]);

  return {
    source: serializeAdminSource(refreshed, {
      totalJobCount,
      activeJobCount,
      failedRunsCount
    }),
    mode: execResult.mode,
    message: execResult.message,
    fetchRun: execResult.fetchRun ?? null
  };
}

export async function listAdminFetchRuns(
  query: ListAdminFetchRunsQuery
): Promise<AdminFetchRunSummary[]> {
  const prisma = getPrismaClient();
  const runs = await prisma.fetchRun.findMany({
    where: {
      ...(query.status ? { status: query.status } : {}),
      ...(query.sourceId ? { sourceId: query.sourceId } : {})
    },
    include: {
      source: { select: { slug: true, name: true } }
    },
    orderBy: { startedAt: "desc" },
    take: query.limit
  });

  return runs.map(serializeAdminFetchRun);
}

const adminJobInclude = {
  company: { select: { name: true } },
  source: { select: { id: true, slug: true, name: true } },
  skills: {
    select: { name: true, normalizedName: true, isRequired: true },
    orderBy: [{ isRequired: "desc" as const }, { name: "asc" as const }]
  }
} satisfies Prisma.JobInclude;

function serializeAdminJob(
  row: Prisma.JobGetPayload<{ include: typeof adminJobInclude }>
): AdminJobInspectionSummary {
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    status: row.status,
    opportunityType: row.opportunityType,
    workMode: row.workMode,
    location: row.location,
    isIndiaRemote: row.isIndiaRemote,
    canonicalUrl: row.canonicalUrl,
    applyUrl: row.applyUrl,
    externalId: row.externalId,
    contentHash: row.contentHash,
    minCgpa: row.minCgpa,
    maxActiveBacklogs: row.maxActiveBacklogs,
    eligibleBranches: row.eligibleBranches,
    eligibleDegrees: row.eligibleDegrees,
    eligibleGradYears: row.eligibleGradYears,
    stipendMin: row.stipendMin,
    stipendMax: row.stipendMax,
    ctcMinLpa: row.ctcMinLpa,
    ctcMaxLpa: row.ctcMaxLpa,
    description: row.description,
    eligibilityNotes: row.eligibilityNotes,
    needsReview: row.needsReview,
    reviewReason: row.reviewReason,
    flaggedAt: row.flaggedAt ? row.flaggedAt.toISOString() : null,
    lastSeenAt: row.lastSeenAt ? row.lastSeenAt.toISOString() : null,
    missingRunCount: row.missingRunCount,
    postedAt: row.postedAt ? row.postedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    companyName: row.company.name,
    sourceId: row.source?.id ?? null,
    sourceSlug: row.source?.slug ?? null,
    sourceName: row.source?.name ?? null,
    skills: row.skills
  };
}

export async function listAdminJobs(query: ListAdminJobsQuery): Promise<{
  items: AdminJobInspectionSummary[];
  meta: PaginationMeta;
}> {
  const prisma = getPrismaClient();
  const skip = (query.page - 1) * query.limit;

  const where: Prisma.JobWhereInput = {
    ...(query.status ? { status: query.status } : {}),
    ...(query.sourceId ? { sourceId: query.sourceId } : {}),
    ...(query.needsReview !== undefined ? { needsReview: query.needsReview } : {}),
    ...(query.search
      ? {
          OR: [
            { title: { contains: query.search, mode: "insensitive" } },
            { company: { name: { contains: query.search, mode: "insensitive" } } },
            { location: { contains: query.search, mode: "insensitive" } }
          ]
        }
      : {})
  };

  const [rows, total] = await Promise.all([
    prisma.job.findMany({
      where,
      include: adminJobInclude,
      orderBy: [{ needsReview: "desc" }, { updatedAt: "desc" }],
      skip,
      take: query.limit
    }),
    prisma.job.count({ where })
  ]);

  return {
    items: rows.map(serializeAdminJob),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit))
    }
  };
}

export async function getAdminJobById(
  jobId: string
): Promise<AdminJobInspectionSummary> {
  const prisma = getPrismaClient();
  const row = await prisma.job.findUnique({
    where: { id: jobId },
    include: adminJobInclude
  });
  if (!row) {
    throw new NotFoundError(`Job '${jobId}' was not found`);
  }
  return serializeAdminJob(row);
}

export async function reviewAdminJob(
  adminUserId: string,
  jobId: string,
  input: ReviewAdminJobBody
): Promise<AdminJobInspectionSummary> {
  const prisma = getPrismaClient();
  const existing = await prisma.job.findUnique({
    where: { id: jobId },
    include: adminJobInclude
  });

  if (!existing) {
    throw new NotFoundError(`Job '${jobId}' was not found`);
  }

  const nextStatus = input.nextStatus ?? existing.status;

  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.job.update({
      where: { id: existing.id },
      data: {
        needsReview: input.needsReview,
        reviewReason: input.needsReview
          ? (input.reviewReason ?? "Flagged by administrator for data review.")
          : null,
        flaggedAt: input.needsReview ? new Date() : null,
        flaggedById: input.needsReview ? adminUserId : null,
        ...(input.nextStatus ? { status: input.nextStatus } : {})
      },
      include: adminJobInclude
    });

    await tx.jobHistory.create({
      data: {
        jobId: existing.id,
        action: input.needsReview ? "FLAGGED_FOR_REVIEW" : "REVIEW_RESOLVED",
        changedFields: input.nextStatus
          ? ["needsReview", "status"]
          : ["needsReview"],
        previousSnapshot: {
          needsReview: existing.needsReview,
          status: existing.status
        },
        reason: input.reviewReason ?? undefined
      }
    });

    await tx.adminAuditLog.create({
      data: {
        adminUserId,
        action: input.needsReview
          ? "JOB_FLAGGED_FOR_REVIEW"
          : "JOB_REVIEW_RESOLVED",
        targetType: "Job",
        targetId: existing.id,
        summary: input.needsReview
          ? `Flagged "${existing.title}" at ${existing.company.name} for review.`
          : `Resolved review flag on "${existing.title}" at ${existing.company.name}.`,
        previousState: {
          needsReview: existing.needsReview,
          reviewReason: existing.reviewReason,
          status: existing.status
        },
        newState: {
          needsReview: row.needsReview,
          reviewReason: row.reviewReason,
          status: row.status
        }
      }
    });

    return row;
  });

  if (input.nextStatus && input.nextStatus !== existing.status) {
    await recalculateMatchesForJobs([existing.id]);
  }

  return serializeAdminJob(updated);
}

export async function listAdminAuditLogs(query: ListAdminAuditLogsQuery): Promise<{
  items: AdminAuditLogSummary[];
  meta: PaginationMeta;
}> {
  const prisma = getPrismaClient();
  const skip = (query.page - 1) * query.limit;

  const where: Prisma.AdminAuditLogWhereInput = {
    ...(query.action ? { action: query.action } : {}),
    ...(query.targetType ? { targetType: query.targetType } : {})
  };

  const [rows, total] = await Promise.all([
    prisma.adminAuditLog.findMany({
      where,
      include: {
        adminUser: {
          select: { id: true, fullName: true, email: true }
        }
      },
      orderBy: { createdAt: "desc" },
      skip,
      take: query.limit
    }),
    prisma.adminAuditLog.count({ where })
  ]);

  return {
    items: rows.map((row) => ({
      id: row.id,
      adminUserId: row.adminUserId,
      adminName: row.adminUser.fullName,
      adminEmail: row.adminUser.email,
      action: row.action,
      targetType: row.targetType,
      targetId: row.targetId,
      summary: row.summary,
      previousState: redactSensitiveJson(row.previousState),
      newState: redactSensitiveJson(row.newState),
      metadata: redactSensitiveJson(row.metadata),
      createdAt: row.createdAt.toISOString()
    })),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit))
    }
  };
}

export async function triggerAdminRapidApiIngestion(adminUserId: string) {
  const result = await runNativeIngestionCycle({
    triggeredBy: adminUserId
  });
  const workerStatus = await getNativeWorkerStatus();
  const prisma = getPrismaClient();

  await prisma.adminAuditLog.create({
    data: {
      adminUserId,
      action: "TRIGGER_INGESTION",
      targetType: "INGESTION_WORKER",
      targetId: "node-native-rapidapi-worker",
      summary: result.executed
        ? `Triggered RapidAPI Career Site Jobs ingestion (discovered=${result.stats?.discovered ?? 0}, created=${result.stats?.created ?? 0}, updated=${result.stats?.updated ?? 0})`
        : `Manual RapidAPI ingestion skipped: ${result.reason ?? "unavailable"}`,
      newState: (result.stats ?? { reason: result.reason }) as Prisma.InputJsonValue
    }
  });

  return {
    ...result,
    workerStatus
  };
}

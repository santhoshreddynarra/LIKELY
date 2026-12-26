import type { NativeWorkerStatusSummary } from "@likely/shared";
import { getEnv } from "../../config/env";
import { getLogger } from "../../config/logger";
import { getPrismaClient } from "../../config/prisma";
import {
  processIngestionBatch,
  syncIngestionSources
} from "./ingestion.service";
import {
  RapidApiCareerSiteAdapter,
  type RapidApiAdapterOptions
} from "./rapidapi.adapter";
import { recordWorkerHeartbeat } from "./workerMonitor";

const ADVISORY_LOCK_KEY = 84729103;
const ADVISORY_LOCK_TX_TIMEOUT_MS = 15 * 60 * 1000;
const NATIVE_SOURCE_SLUG = "rapidapi-career-site-india";

let schedulerTimer: NodeJS.Timeout | null = null;
let bootTimer: NodeJS.Timeout | null = null;
let isRunningLocally = false;

interface WorkerTrackingState {
  status: "idle" | "running" | "error" | "disabled";
  lastSyncAt: string | null;
  lastFailedSyncAt: string | null;
  nextScheduledSyncAt: string | null;
  lastErrorMessage: string | null;
  totalDiscovered: number;
  totalIngested: number;
  failedRequests: number;
  lastRunStats: {
    discovered: number;
    accepted: number;
    rejected: number;
    created: number;
    updated: number;
  } | null;
}

const state: WorkerTrackingState = {
  status: "idle",
  lastSyncAt: null,
  lastFailedSyncAt: null,
  nextScheduledSyncAt: null,
  lastErrorMessage: null,
  totalDiscovered: 0,
  totalIngested: 0,
  failedRequests: 0,
  lastRunStats: null
};

export function resetNativeWorkerStateForTests(): void {
  state.status = "idle";
  state.lastSyncAt = null;
  state.lastFailedSyncAt = null;
  state.nextScheduledSyncAt = null;
  state.lastErrorMessage = null;
  state.totalDiscovered = 0;
  state.totalIngested = 0;
  state.failedRequests = 0;
  state.lastRunStats = null;
  isRunningLocally = false;
}

export async function getNativeWorkerStatus(): Promise<NativeWorkerStatusSummary> {
  const env = getEnv();
  let verifiedJobsCount = 0;
  let indexedJobsCount = 0;

  try {
    const prisma = getPrismaClient();
    const [verified, indexed] = await Promise.all([
      prisma.job.count({
        where: { status: "ACTIVE", verificationStatus: "LIVE_VERIFIED" }
      }),
      prisma.job.count({
        where: { status: "ACTIVE", verificationStatus: { not: "LIVE_VERIFIED" } }
      })
    ]);
    verifiedJobsCount = verified;
    indexedJobsCount = indexed;
  } catch {
    // Non-fatal in unit tests
  }

  const enabled = env.ingestionEnabled && Boolean(env.RAPIDAPI_KEY);
  return {
    enabled,
    status: enabled ? state.status : "disabled",
    intervalMinutes: env.INGESTION_INTERVAL_MINUTES,
    lastSyncAt: state.lastSyncAt,
    lastFailedSyncAt: state.lastFailedSyncAt,
    nextScheduledSyncAt: state.nextScheduledSyncAt,
    lastErrorMessage: state.lastErrorMessage,
    totalDiscovered: state.totalDiscovered,
    totalIngested: state.totalIngested,
    failedRequests: state.failedRequests,
    verifiedJobsCount,
    indexedJobsCount,
    lastRunStats: state.lastRunStats
  };
}

/**
 * Executes `fn` while holding a transaction-scoped PostgreSQL advisory lock.
 * Because Prisma binds a single PostgreSQL connection to the interactive
 * transaction, lock acquisition and automatic release on commit/rollback/drop
 * always occur on the same connection.
 */
export async function withIngestionAdvisoryLock<T>(
  fn: () => Promise<T>
): Promise<{ acquired: true; result: T } | { acquired: false }> {
  const prisma = getPrismaClient();
  return prisma.$transaction(
    async (tx) => {
      const rows = await tx.$queryRaw<Array<{ acquired: boolean }>>`
        SELECT pg_try_advisory_xact_lock(${ADVISORY_LOCK_KEY}) AS acquired
      `;
      if (!rows[0]?.acquired) {
        return { acquired: false } as const;
      }
      const result = await fn();
      return { acquired: true, result } as const;
    },
    {
      maxWait: 5000,
      timeout: ADVISORY_LOCK_TX_TIMEOUT_MS
    }
  );
}

export interface RunNativeIngestionOptions {
  adapterOptions?: RapidApiAdapterOptions;
  skipAdvisoryLock?: boolean;
  triggeredBy?: string;
}

export async function runNativeIngestionCycle(
  options: RunNativeIngestionOptions = {}
): Promise<{
  executed: boolean;
  reason?: string;
  stats?: WorkerTrackingState["lastRunStats"];
}> {
  const env = getEnv();
  const logger = getLogger();

  if (isRunningLocally) {
    return { executed: false, reason: "Ingestion cycle already running in this instance" };
  }

  const apiKey = options.adapterOptions?.apiKey ?? env.RAPIDAPI_KEY;
  if (!apiKey) {
    return { executed: false, reason: "RAPIDAPI_KEY is not configured" };
  }

  const executeCycle = async (): Promise<{
    executed: boolean;
    reason?: string;
    stats?: WorkerTrackingState["lastRunStats"];
  }> => {
    isRunningLocally = true;
    state.status = "running";
    const startedAt = Date.now();

    try {
      await recordWorkerHeartbeat({
        workerId: "node-native-rapidapi-worker",
        status: "running",
        sourcesChecked: 1,
        message: options.triggeredBy
          ? `Manual ingestion triggered by ${options.triggeredBy}`
          : "Scheduled RapidAPI Career Site Jobs ingestion started"
      });

      await syncIngestionSources({
        sources: [
          {
            name: "RapidAPI Career Site Jobs (India)",
            slug: NATIVE_SOURCE_SLUG,
            sourceType: "COMPANY_CAREERS",
            adapterType: "rapidapi_career_site",
            baseUrl: `https://${options.adapterOptions?.apiHost ?? env.RAPIDAPI_HOST}/api/public/v1/jobs`,
            isActive: true,
            rateLimitMs: 400,
            respectRobotsTxt: false
          }
        ]
      });

      const adapter = new RapidApiCareerSiteAdapter(options.adapterOptions);
      const discovery = await adapter.discoverIndiaEarlyCareerJobs();

      const batchResult = await processIngestionBatch({
        sourceSlug: NATIVE_SOURCE_SLUG,
        status:
          discovery.items.length === 0 && discovery.errors.length > 0
            ? "FAILED"
            : "COMPLETED",
        isFullSnapshot: false,
        durationMs: Date.now() - startedAt,
        errorMessage:
          discovery.errors.length > 0 ? discovery.errors.join("; ").slice(0, 2000) : null,
        metadata: {
          discoveredCount: discovery.discoveredCount,
          acceptedCount: discovery.acceptedCount,
          rejectedCount: discovery.rejectedCount,
          failedRequests: discovery.failedRequests
        },
        items: discovery.items
      });

      const created = batchResult.fetchRun.itemsCreated;
      const updated = batchResult.fetchRun.itemsUpdated;
      const rejected = discovery.rejectedCount + batchResult.fetchRun.itemsSkipped;
      const runStats = {
        discovered: discovery.discoveredCount,
        accepted: discovery.acceptedCount,
        rejected,
        created,
        updated
      };

      state.status = discovery.errors.length > 0 && created + updated === 0 ? "error" : "idle";
      state.lastSyncAt = new Date().toISOString();
      if (discovery.errors.length > 0) {
        state.lastFailedSyncAt = state.lastSyncAt;
        state.lastErrorMessage = discovery.errors[0] ?? null;
      } else {
        state.lastErrorMessage = null;
      }
      state.totalDiscovered += discovery.discoveredCount;
      state.totalIngested += created + updated;
      state.failedRequests += discovery.failedRequests;
      state.lastRunStats = runStats;

      await recordWorkerHeartbeat({
        workerId: "node-native-rapidapi-worker",
        status: state.status === "error" ? "error" : "idle",
        sourcesChecked: 1,
        lastRunStatus: batchResult.fetchRun.status,
        message: `Discovered ${runStats.discovered}, accepted ${runStats.accepted}, rejected ${runStats.rejected}, created ${created}, updated ${updated}`
      });

      logger.info({ ...runStats, durationMs: Date.now() - startedAt }, "Native RapidAPI ingestion cycle complete");
      return { executed: true, stats: runStats };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      state.status = "error";
      state.lastFailedSyncAt = new Date().toISOString();
      state.lastErrorMessage = message;
      state.failedRequests += 1;

      await recordWorkerHeartbeat({
        workerId: "node-native-rapidapi-worker",
        status: "error",
        sourcesChecked: 1,
        lastRunStatus: "FAILED",
        message
      });

      logger.error({ err: message }, "Native RapidAPI ingestion cycle failed");
      throw err;
    } finally {
      isRunningLocally = false;
    }
  };

  if (options.skipAdvisoryLock) {
    return executeCycle();
  }

  const locked = await withIngestionAdvisoryLock(executeCycle);
  if (!locked.acquired) {
    logger.info("Skipping RapidAPI ingestion cycle: advisory lock held by another instance");
    return { executed: false, reason: "Advisory lock held by another backend instance" };
  }

  return locked.result;
}

export function startNativeIngestionWorker(): void {
  const env = getEnv();
  const logger = getLogger();

  if (!env.ingestionEnabled || !env.RAPIDAPI_KEY) {
    logger.info(
      {
        ingestionEnabled: env.ingestionEnabled,
        hasRapidApiKey: Boolean(env.RAPIDAPI_KEY)
      },
      "Native RapidAPI ingestion scheduler not started"
    );
    return;
  }

  if (schedulerTimer) {
    return;
  }

  const intervalMs = env.INGESTION_INTERVAL_MINUTES * 60 * 1000;
  state.nextScheduledSyncAt = new Date(Date.now() + intervalMs).toISOString();

  schedulerTimer = setInterval(() => {
    state.nextScheduledSyncAt = new Date(Date.now() + intervalMs).toISOString();
    void runNativeIngestionCycle().catch(() => {
      // Logged inside runNativeIngestionCycle
    });
  }, intervalMs);

  schedulerTimer.unref?.();

  if (env.NODE_ENV !== "test") {
    bootTimer = setTimeout(() => {
      bootTimer = null;
      void (async () => {
        try {
          const prisma = getPrismaClient();
          const activeCount = await prisma.job.count({
            where: { status: "ACTIVE" }
          });
          if (activeCount === 0) {
            logger.info("No active jobs found on startup; triggering initial RapidAPI ingestion cycle");
            await runNativeIngestionCycle({ triggeredBy: "startup-empty-db" });
          }
        } catch (err) {
          logger.warn(
            { err: err instanceof Error ? err.message : String(err) },
            "Initial startup ingestion check failed"
          );
        }
      })();
    }, 5000);
    bootTimer.unref?.();
  }

  logger.info(
    { intervalMinutes: env.INGESTION_INTERVAL_MINUTES, nextScheduledSyncAt: state.nextScheduledSyncAt },
    "Started native Node.js RapidAPI ingestion scheduler"
  );
}

export function stopNativeIngestionWorker(): void {
  if (bootTimer) {
    clearTimeout(bootTimer);
    bootTimer = null;
  }
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}

import type {
  HealthCheckPayload,
  HealthDependencyCheck,
  HealthWorkerCheck
} from "@likely/shared";
import { getEnv } from "../../config/env";
import { getPrismaClient } from "../../config/prisma";
import { getRedisClient } from "../../config/redis";
import { getErrorTrackingStatus } from "../../services/errorTracker";
import { getWorkerMonitorStatus } from "../ingestion/workerMonitor";

export interface HealthCheckDeps {
  checkDatabase: () => Promise<HealthDependencyCheck>;
  checkRedis: () => Promise<HealthDependencyCheck>;
  checkIngestionWorker?: () => Promise<HealthWorkerCheck>;
}

export async function defaultCheckDatabase(): Promise<HealthDependencyCheck> {
  const startedAt = performance.now();
  try {
    const prisma = getPrismaClient();
    await prisma.$queryRaw`SELECT 1`;
    const schemaCheck = await prisma.$queryRaw<
      Array<{
        has_user: boolean;
        has_fetch_run: boolean;
        has_job: boolean;
        has_job_source: boolean;
      }>
    >`
      SELECT
        to_regclass('public."User"') IS NOT NULL AS has_user,
        to_regclass('public."FetchRun"') IS NOT NULL AS has_fetch_run,
        to_regclass('public."Job"') IS NOT NULL AS has_job,
        to_regclass('public."JobSource"') IS NOT NULL AS has_job_source
    `;
    const row = schemaCheck[0];
    const missing: string[] = [];
    if (!row?.has_user) missing.push("User");
    if (!row?.has_fetch_run) missing.push("FetchRun");
    if (!row?.has_job) missing.push("Job");
    if (!row?.has_job_source) missing.push("JobSource");

    if (missing.length > 0) {
      return {
        status: "down",
        latencyMs: Math.round(performance.now() - startedAt),
        message: `Database schema missing required tables (${missing.join(", ")}). Run prisma migrate deploy.`
      };
    }

    return {
      status: "up",
      latencyMs: Math.round(performance.now() - startedAt)
    };
  } catch (err) {
    return {
      status: "down",
      latencyMs: Math.round(performance.now() - startedAt),
      message: err instanceof Error ? err.message : "Database check failed"
    };
  }
}

export async function defaultCheckRedis(): Promise<HealthDependencyCheck> {
  const redis = getRedisClient();
  if (!redis) {
    return {
      status: "not_configured",
      message: "REDIS_URL is not configured"
    };
  }

  const startedAt = performance.now();
  try {
    if (redis.status === "wait") {
      await Promise.race([
        redis.connect(),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error("Redis connect timeout")), 1000)
        )
      ]);
    }

    const pong = await Promise.race([
      redis.ping(),
      new Promise<string>((_, reject) =>
        setTimeout(() => reject(new Error("Redis ping timeout")), 1000)
      )
    ]);

    return {
      status: pong === "PONG" ? "up" : "degraded",
      latencyMs: Math.round(performance.now() - startedAt)
    };
  } catch (err) {
    return {
      status: "down",
      latencyMs: Math.round(performance.now() - startedAt),
      message: err instanceof Error ? err.message : "Redis check failed"
    };
  }
}

export async function buildHealthReport(
  deps: HealthCheckDeps = {
    checkDatabase: defaultCheckDatabase,
    checkRedis: defaultCheckRedis,
    checkIngestionWorker: getWorkerMonitorStatus
  }
): Promise<{ payload: HealthCheckPayload; httpStatus: number }> {
  const env = getEnv();
  const [database, redis, ingestionWorker] = await Promise.all([
    deps.checkDatabase(),
    deps.checkRedis(),
    (deps.checkIngestionWorker ?? getWorkerMonitorStatus)()
  ]);
  const errorTracking = getErrorTrackingStatus();

  const isDatabaseHealthy = database.status === "up";
  const isRedisHealthy =
    redis.status === "up" || redis.status === "not_configured";
  const isWorkerHealthy =
    ingestionWorker.status === "up" ||
    ingestionWorker.status === "not_configured";

  const overallStatus =
    isDatabaseHealthy && isRedisHealthy && isWorkerHealthy ? "ok" : "degraded";

  const payload: HealthCheckPayload = {
    status: overallStatus,
    service: "likely-api",
    version: "0.1.0",
    apiVersion: env.API_VERSION,
    environment: env.NODE_ENV,
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.round(process.uptime()),
    checks: {
      database,
      redis,
      ingestionWorker
    },
    monitoring: {
      errorTrackingEnabled: errorTracking.errorTrackingEnabled,
      rateLimitingEnabled: env.rateLimitEnabled,
      recentErrorCount: errorTracking.recentErrorCount
    }
  };

  return {
    payload,
    httpStatus: isDatabaseHealthy ? 200 : 503
  };
}

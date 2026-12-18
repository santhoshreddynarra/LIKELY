import type {
  HealthCheckPayload,
  HealthDependencyCheck
} from "@likely/shared";
import { getEnv } from "../../config/env";
import { getPrismaClient } from "../../config/prisma";
import { getRedisClient } from "../../config/redis";

export interface HealthCheckDeps {
  checkDatabase: () => Promise<HealthDependencyCheck>;
  checkRedis: () => Promise<HealthDependencyCheck>;
}

export async function defaultCheckDatabase(): Promise<HealthDependencyCheck> {
  const startedAt = performance.now();
  try {
    const prisma = getPrismaClient();
    await prisma.$queryRaw`SELECT 1`;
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
    checkRedis: defaultCheckRedis
  }
): Promise<{ payload: HealthCheckPayload; httpStatus: number }> {
  const env = getEnv();
  const [database, redis] = await Promise.all([
    deps.checkDatabase(),
    deps.checkRedis()
  ]);

  const isDatabaseHealthy = database.status === "up";
  const isRedisHealthy =
    redis.status === "up" || redis.status === "not_configured";

  const overallStatus =
    isDatabaseHealthy && isRedisHealthy ? "ok" : "degraded";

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
      redis
    }
  };

  return {
    payload,
    httpStatus: isDatabaseHealthy ? 200 : 503
  };
}

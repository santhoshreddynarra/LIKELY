import type { HealthWorkerCheck } from "@likely/shared";
import { getEnv } from "../../config/env";
import { getPrismaClient } from "../../config/prisma";
import { getRedisClient } from "../../config/redis";
import { isNotificationWorkerRunning } from "../alerts/alerts.queue";

export interface WorkerHeartbeatPayload {
  workerId: string;
  status: "idle" | "running" | "error";
  sourcesChecked?: number;
  lastRunStatus?: string;
  message?: string;
  timestamp?: string;
}

const REDIS_HEARTBEAT_KEY = "likely:ingestion:worker:heartbeat";
let memoryHeartbeat: (WorkerHeartbeatPayload & { receivedAt: string }) | null =
  null;

export function resetWorkerMonitorForTests(): void {
  memoryHeartbeat = null;
}

export async function recordWorkerHeartbeat(
  payload: WorkerHeartbeatPayload
): Promise<WorkerHeartbeatPayload & { receivedAt: string }> {
  const env = getEnv();
  const record = {
    ...payload,
    timestamp: payload.timestamp ?? new Date().toISOString(),
    receivedAt: new Date().toISOString()
  };

  memoryHeartbeat = record;

  const redis = getRedisClient();
  if (redis) {
    try {
      if (redis.status === "wait") {
        await Promise.race([
          redis.connect(),
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error("Redis connect timeout")), 500)
          )
        ]);
      }
      if (redis.status === "ready") {
        await redis.set(
          REDIS_HEARTBEAT_KEY,
          JSON.stringify(record),
          "EX",
          env.WORKER_HEARTBEAT_TTL_SECONDS
        );
      }
    } catch {
      // Keep memory fallback when Redis is unreachable
    }
  }

  return record;
}

export async function getWorkerMonitorStatus(): Promise<HealthWorkerCheck> {
  const env = getEnv();
  const notificationWorkerRunning = isNotificationWorkerRunning();
  let activeFetchRuns = 0;

  try {
    const prisma = getPrismaClient();
    activeFetchRuns = await prisma.fetchRun.count({
      where: { status: "RUNNING" }
    });
  } catch {
    // Non-fatal in unit tests where DB isn't mocked
  }

  const redis = getRedisClient();
  let storedHeartbeat = memoryHeartbeat;

  if (redis && redis.status === "ready") {
    try {
      const raw = await redis.get(REDIS_HEARTBEAT_KEY);
      if (raw) {
        storedHeartbeat = JSON.parse(raw) as WorkerHeartbeatPayload & {
          receivedAt: string;
        };
      }
    } catch {
      // Fallback safely
    }
  }

  if (!storedHeartbeat) {
    const message = !env.ingestionEnabled
      ? "Native ingestion worker disabled (INGESTION_ENABLED=false)"
      : !env.RAPIDAPI_KEY
        ? "Ingestion worker waiting for RAPIDAPI_KEY configuration"
        : "No external ingestion worker heartbeat recorded yet";
    return {
      status: "not_configured",
      activeFetchRuns,
      lastHeartbeatAt: null,
      notificationWorkerRunning,
      message
    };
  }

  const ageMs =
    Date.now() - new Date(storedHeartbeat.receivedAt).getTime();
  const isStale = ageMs > env.WORKER_HEARTBEAT_TTL_SECONDS * 1000;

  if (storedHeartbeat.status === "error" || isStale) {
    return {
      status: "degraded",
      activeFetchRuns,
      lastHeartbeatAt: storedHeartbeat.receivedAt,
      notificationWorkerRunning,
      message: isStale
        ? "Ingestion worker heartbeat expired"
        : storedHeartbeat.message || "Ingestion worker reported error status"
    };
  }

  return {
    status: "up",
    activeFetchRuns,
    lastHeartbeatAt: storedHeartbeat.receivedAt,
    notificationWorkerRunning,
    message: storedHeartbeat.message || `Worker ${storedHeartbeat.workerId} active`
  };
}

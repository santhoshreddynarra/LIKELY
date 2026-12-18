import { Queue } from "bullmq";
import { getEnv } from "../config/env";
import { getLogger } from "../config/logger";

export const QUEUE_NAMES = {
  JOB_INGESTION: "likely-job-ingestion",
  NOTIFICATION_DISPATCH: "likely-notification-dispatch",
  RESUME_MATCHING: "likely-resume-matching"
} as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];

const queues = new Map<QueueName, Queue>();

function parseRedisConnectionOptions(redisUrl: string) {
  const parsed = new URL(redisUrl);
  return {
    host: parsed.hostname,
    port: Number(parsed.port || 6379),
    ...(parsed.password ? { password: decodeURIComponent(parsed.password) } : {}),
    ...(parsed.username ? { username: decodeURIComponent(parsed.username) } : {}),
    maxRetriesPerRequest: null as null
  };
}

export function getOrCreateQueue(name: QueueName): Queue | null {
  const env = getEnv();
  if (!env.REDIS_URL) {
    return null;
  }

  const existing = queues.get(name);
  if (existing) {
    return existing;
  }

  const logger = getLogger();
  const queue = new Queue(name, {
    connection: parseRedisConnectionOptions(env.REDIS_URL)
  });

  queue.on("error", (err) => {
    logger.warn({ queue: name, err: err.message }, "BullMQ queue error");
  });

  queues.set(name, queue);
  return queue;
}

export async function closeAllQueues(): Promise<void> {
  const closePromises = Array.from(queues.values()).map((queue) =>
    queue.close().catch(() => undefined)
  );
  await Promise.all(closePromises);
  queues.clear();
}

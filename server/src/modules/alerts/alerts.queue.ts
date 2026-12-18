import type { NotificationChannel } from "@likely/shared";
import { Worker, type Job } from "bullmq";
import { getEnv } from "../../config/env";
import { getLogger } from "../../config/logger";
import { getOrCreateQueue, QUEUE_NAMES } from "../../services/queue";
import {
  deliverNotificationChannelById,
  runNewJobAlertPipeline
} from "./alerts.pipeline";

export type AlertQueueJobData =
  | {
      kind: "evaluate-new-jobs";
      jobIds: string[];
    }
  | {
      kind: "deliver-channel";
      notificationId: string;
      deliveryId: string;
      userId: string;
      jobId: string;
      channel: NotificationChannel;
    };

let notificationWorker: Worker<AlertQueueJobData> | null = null;
let autoDispatchOverride: boolean | null = null;

export function setAutoAlertDispatchForTests(enabled: boolean | null): void {
  autoDispatchOverride = enabled;
}

export function shouldAutoDispatchAlerts(): boolean {
  if (autoDispatchOverride !== null) {
    return autoDispatchOverride;
  }
  const env = getEnv();
  return env.ALERTS_ENABLED && env.NODE_ENV !== "test";
}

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

export async function enqueueChannelDeliveryJob(args: {
  notificationId: string;
  deliveryId: string;
  userId: string;
  jobId: string;
  channel: NotificationChannel;
}): Promise<void> {
  const queue = getOrCreateQueue(QUEUE_NAMES.NOTIFICATION_DISPATCH);
  if (!queue) {
    await deliverNotificationChannelById(args.deliveryId, {
      isFinalAttempt: true
    });
    return;
  }

  await queue.add(
    "deliver-channel",
    {
      kind: "deliver-channel",
      ...args
    },
    {
      jobId: `delivery-${args.deliveryId}`,
      attempts: 3,
      backoff: {
        type: "exponential",
        delay: 250
      },
      removeOnComplete: 200,
      removeOnFail: 200
    }
  );
}

export async function enqueueIngestedJobsForAlerts(
  jobIds: string[]
): Promise<boolean> {
  const uniqueJobIds = Array.from(new Set(jobIds.filter(Boolean)));
  if (uniqueJobIds.length === 0 || !shouldAutoDispatchAlerts()) {
    return false;
  }

  const queue = getOrCreateQueue(QUEUE_NAMES.NOTIFICATION_DISPATCH);
  if (!queue) {
    for (const id of uniqueJobIds) {
      await runNewJobAlertPipeline(id, { deliveryMode: "inline" });
    }
    return true;
  }

  await queue.add(
    "evaluate-new-jobs",
    {
      kind: "evaluate-new-jobs",
      jobIds: uniqueJobIds
    },
    {
      attempts: 3,
      backoff: {
        type: "exponential",
        delay: 500
      },
      removeOnComplete: 100,
      removeOnFail: 100
    }
  );

  return true;
}

export function startNotificationWorker(): Worker<AlertQueueJobData> | null {
  const env = getEnv();
  const logger = getLogger();
  if (!env.REDIS_URL || !env.ALERTS_ENABLED) {
    return null;
  }

  if (notificationWorker) {
    return notificationWorker;
  }

  notificationWorker = new Worker<AlertQueueJobData>(
    QUEUE_NAMES.NOTIFICATION_DISPATCH,
    async (job: Job<AlertQueueJobData>) => {
      if (job.data.kind === "evaluate-new-jobs") {
        for (const jobId of job.data.jobIds) {
          await runNewJobAlertPipeline(jobId, {
            deliveryMode: "enqueue",
            enqueueDeliveryFn: enqueueChannelDeliveryJob
          });
        }
        return;
      }

      if (job.data.kind === "deliver-channel") {
        const maxAttempts = job.opts.attempts ?? 1;
        const isFinalAttempt = job.attemptsMade + 1 >= maxAttempts;
        await deliverNotificationChannelById(job.data.deliveryId, {
          isFinalAttempt
        });
      }
    },
    {
      connection: parseRedisConnectionOptions(env.REDIS_URL),
      concurrency: 5,
      limiter: {
        max: 25,
        duration: 1000
      }
    }
  );

  notificationWorker.on("failed", (job, err) => {
    logger.warn(
      {
        jobId: job?.id,
        kind: job?.data?.kind,
        attemptsMade: job?.attemptsMade,
        err: err.message
      },
      "BullMQ notification job failed"
    );
  });

  return notificationWorker;
}

export function isNotificationWorkerRunning(): boolean {
  return notificationWorker !== null;
}

export async function closeNotificationWorker(): Promise<void> {
  if (notificationWorker) {
    await notificationWorker.close();
    notificationWorker = null;
  }
}

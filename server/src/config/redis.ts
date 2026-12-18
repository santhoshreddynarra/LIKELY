import Redis from "ioredis";
import { getEnv } from "./env";
import { getLogger } from "./logger";

let redisClient: Redis | null = null;

export function getRedisClient(): Redis | null {
  const env = getEnv();
  if (!env.REDIS_URL) {
    return null;
  }

  if (!redisClient) {
    const logger = getLogger();
    redisClient = new Redis(env.REDIS_URL, {
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
      lazyConnect: true,
      retryStrategy(times) {
        if (times > 3) {
          return null;
        }
        return Math.min(times * 250, 1000);
      }
    });

    redisClient.on("error", (err) => {
      logger.warn({ err: err.message }, "Redis connection error");
    });
  }

  return redisClient;
}

export async function disconnectRedis(): Promise<void> {
  if (redisClient) {
    try {
      await redisClient.quit();
    } catch {
      redisClient.disconnect();
    } finally {
      redisClient = null;
    }
  }
}

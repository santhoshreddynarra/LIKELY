import type { NextFunction, Request, Response } from "express";
import { getEnv } from "../config/env";
import { getRedisClient } from "../config/redis";
import { sendError } from "../utils/apiResponse";

export interface RateLimitOptions {
  keyPrefix: string;
  windowMs: number;
  maxRequests: number;
  forceEnable?: boolean;
  skipHealthRoutes?: boolean;
}

interface CounterRecord {
  count: number;
  resetAtMs: number;
}

const memoryStores = new Map<string, Map<string, CounterRecord>>();

export function resetRateLimitStoresForTests(): void {
  memoryStores.clear();
}

function getClientIdentifier(req: Request): string {
  const ip =
    req.ip ||
    req.socket?.remoteAddress ||
    "unknown";
  return ip;
}

function incrementMemoryCounter(
  bucketName: string,
  key: string,
  windowMs: number
): CounterRecord {
  let bucket = memoryStores.get(bucketName);
  if (!bucket) {
    bucket = new Map();
    memoryStores.set(bucketName, bucket);
  }

  const now = Date.now();
  const existing = bucket.get(key);
  if (!existing || existing.resetAtMs <= now) {
    const fresh: CounterRecord = {
      count: 1,
      resetAtMs: now + windowMs
    };
    bucket.set(key, fresh);
    // Prune expired keys periodically to keep memory bounded
    if (bucket.size > 5000) {
      for (const [entryKey, record] of bucket.entries()) {
        if (record.resetAtMs <= now) {
          bucket.delete(entryKey);
        }
      }
    }
    return fresh;
  }

  existing.count += 1;
  return existing;
}

async function incrementRedisOrMemory(
  bucketName: string,
  key: string,
  windowMs: number
): Promise<CounterRecord> {
  const redis = getRedisClient();
  if (redis && redis.status === "ready") {
    const redisKey = `likely:ratelimit:${bucketName}:${key}`;
    try {
      const results = await redis
        .multi()
        .incr(redisKey)
        .pttl(redisKey)
        .exec();

      const count = Number(results?.[0]?.[1] ?? 1);
      let ttlMs = Number(results?.[1]?.[1] ?? -1);
      if (ttlMs < 0) {
        await redis.pexpire(redisKey, windowMs);
        ttlMs = windowMs;
      }

      return {
        count,
        resetAtMs: Date.now() + ttlMs
      };
    } catch {
      // Fallback transparently to memory counter so rate limiting never crashes requests
    }
  }

  return incrementMemoryCounter(bucketName, key, windowMs);
}

export function createRateLimiter(
  resolveConfig: () => RateLimitOptions
): (req: Request, res: Response, next: NextFunction) => Promise<void> {
  return async (req: Request, res: Response, next: NextFunction) => {
    const env = getEnv();
    const config = resolveConfig();

    if (!config.forceEnable && !env.rateLimitEnabled) {
      next();
      return;
    }

    if (
      config.skipHealthRoutes &&
      (req.path === "/health" || req.path.startsWith("/health/"))
    ) {
      next();
      return;
    }

    const clientId = getClientIdentifier(req);
    const record = await incrementRedisOrMemory(
      config.keyPrefix,
      clientId,
      config.windowMs
    );

    const remaining = Math.max(0, config.maxRequests - record.count);
    const resetSeconds = Math.max(
      1,
      Math.ceil((record.resetAtMs - Date.now()) / 1000)
    );

    res.setHeader("RateLimit-Limit", String(config.maxRequests));
    res.setHeader("RateLimit-Remaining", String(remaining));
    res.setHeader("RateLimit-Reset", String(resetSeconds));

    if (record.count > config.maxRequests) {
      res.setHeader("Retry-After", String(resetSeconds));
      sendError(
        res,
        429,
        "RATE_LIMIT_EXCEEDED",
        "Too many requests. Please wait before retrying.",
        { retryAfterSeconds: resetSeconds }
      );
      return;
    }

    next();
  };
}

export const globalApiRateLimiter = createRateLimiter(() => {
  const env = getEnv();
  return {
    keyPrefix: "global",
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    maxRequests: env.RATE_LIMIT_MAX_REQUESTS,
    skipHealthRoutes: true
  };
});

export const authRateLimiter = createRateLimiter(() => {
  const env = getEnv();
  return {
    keyPrefix: "auth",
    windowMs: 15 * 60 * 1000,
    maxRequests: env.AUTH_RATE_LIMIT_MAX_REQUESTS
  };
});

export const uploadRateLimiter = createRateLimiter(() => {
  const env = getEnv();
  return {
    keyPrefix: "upload",
    windowMs: 15 * 60 * 1000,
    maxRequests: env.UPLOAD_RATE_LIMIT_MAX_REQUESTS
  };
});

import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import { getEnv } from "./config/env";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler";
import { globalApiRateLimiter } from "./middleware/rateLimit";
import { requestContextMiddleware } from "./middleware/requestContext";
import { createHealthRouter } from "./modules/health/health.routes";
import type { HealthCheckDeps } from "./modules/health/health.service";
import { createV1Router } from "./modules/v1.routes";
import { AppError } from "./utils/appError";

export interface CreateAppOptions {
  healthDeps?: HealthCheckDeps;
}

export function createApp(options?: CreateAppOptions): Express {
  const app = express();
  const env = getEnv();

  app.set("trust proxy", env.TRUST_PROXY);
  app.disable("x-powered-by");
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'none'"],
          frameAncestors: ["'none'"]
        }
      },
      crossOriginResourcePolicy: { policy: "cross-origin" },
      referrerPolicy: { policy: "no-referrer" },
      hsts:
        env.NODE_ENV === "production"
          ? { maxAge: 31536000, includeSubDomains: true }
          : false
    })
  );
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        const isDevLoopback =
          env.NODE_ENV !== "production" &&
          /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
        if (env.corsOriginsList.includes(origin) || isDevLoopback) {
          callback(null, true);
          return;
        }
        callback(
          new AppError(`Origin "${origin}" is not allowed by CORS policy`, {
            statusCode: 403,
            code: "CORS_FORBIDDEN"
          })
        );
      },
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: [
        "Content-Type",
        "Authorization",
        "X-Request-Id",
        "X-Ingestion-Token"
      ],
      exposedHeaders: [
        "X-Request-Id",
        "RateLimit-Limit",
        "RateLimit-Remaining",
        "RateLimit-Reset",
        "Retry-After"
      ],
      maxAge: 600
    })
  );
  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ extended: true, limit: "1mb" }));
  app.use(cookieParser());
  app.use(requestContextMiddleware);

  // Unversioned platform health endpoint required at GET /api/health
  app.use("/api/health", createHealthRouter(options?.healthDeps));

  // Rate-limited versioned API namespace
  app.use(
    "/api/v1",
    globalApiRateLimiter,
    createV1Router({ healthDeps: options?.healthDeps })
  );

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

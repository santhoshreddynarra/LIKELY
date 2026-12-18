import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import { getEnv } from "./config/env";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler";
import { requestContextMiddleware } from "./middleware/requestContext";
import { createHealthRouter } from "./modules/health/health.routes";
import type { HealthCheckDeps } from "./modules/health/health.service";
import { createV1Router } from "./modules/v1.routes";

export interface CreateAppOptions {
  healthDeps?: HealthCheckDeps;
}

export function createApp(options?: CreateAppOptions): Express {
  const app = express();
  const env = getEnv();

  app.disable("x-powered-by");
  app.use(helmet());
  app.use(
    cors({
      origin: env.corsOriginsList,
      credentials: true
    })
  );
  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());
  app.use(requestContextMiddleware);

  // Unversioned platform health endpoint required at GET /api/health
  app.use("/api/health", createHealthRouter(options?.healthDeps));

  // Versioned API namespace
  app.use("/api/v1", createV1Router({ healthDeps: options?.healthDeps }));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

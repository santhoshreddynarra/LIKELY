import { Router } from "express";
import { sendSuccess } from "../utils/apiResponse";
import { createHealthRouter } from "./health/health.routes";
import type { HealthCheckDeps } from "./health/health.service";
import { createJobsRouter } from "./jobs/jobs.routes";

export function createV1Router(options?: {
  healthDeps?: HealthCheckDeps;
}): Router {
  const router = Router();

  router.get("/", (_req, res) => {
    sendSuccess(res, {
      name: "Likely API",
      version: "v1",
      tagline: "Your next opportunity, found.",
      endpoints: {
        health: "/api/health",
        v1Health: "/api/v1/health",
        jobs: "/api/v1/jobs"
      }
    });
  });

  router.use("/health", createHealthRouter(options?.healthDeps));
  router.use("/jobs", createJobsRouter());

  return router;
}

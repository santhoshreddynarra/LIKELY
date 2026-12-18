import { Router } from "express";
import { sendSuccess } from "../utils/apiResponse";
import { createAuthRouter } from "./auth/auth.routes";
import { createHealthRouter } from "./health/health.routes";
import type { HealthCheckDeps } from "./health/health.service";
import { createIngestionRouter } from "./ingestion/ingestion.routes";
import { createAdminRouter } from "./admin/admin.routes";
import { createAlertsRouter } from "./alerts/alerts.routes";
import { createApplicationsRouter } from "./applications/applications.routes";
import { createJobsRouter } from "./jobs/jobs.routes";
import { createMatchesRouter } from "./matching/matching.routes";
import { createProfileRouter } from "./profile/profile.routes";
import { createResumesRouter } from "./resumes/resumes.routes";
import { createSavedJobsRouter } from "./saved-jobs/savedJobs.routes";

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
        auth: "/api/v1/auth",
        profile: "/api/v1/profile",
        jobs: "/api/v1/jobs",
        matches: "/api/v1/matches",
        alerts: "/api/v1/alerts",
        applications: "/api/v1/applications",
        admin: "/api/v1/admin",
        savedJobs: "/api/v1/saved-jobs",
        resumes: "/api/v1/resumes",
        ingestion: "/api/v1/ingestion"
      }
    });
  });

  router.use("/health", createHealthRouter(options?.healthDeps));
  router.use("/auth", createAuthRouter());
  router.use("/profile", createProfileRouter());
  router.use("/jobs", createJobsRouter());
  router.use("/matches", createMatchesRouter());
  router.use("/alerts", createAlertsRouter());
  router.use("/applications", createApplicationsRouter());
  router.use("/admin", createAdminRouter());
  router.use("/saved-jobs", createSavedJobsRouter());
  router.use("/resumes", createResumesRouter());
  router.use("/ingestion", createIngestionRouter());

  return router;
}

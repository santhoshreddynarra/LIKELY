import { Router } from "express";
import { createHealthController } from "./health.controller";
import type { HealthCheckDeps } from "./health.service";

export function createHealthRouter(deps?: HealthCheckDeps): Router {
  const router = Router();
  router.get("/", createHealthController(deps));
  return router;
}

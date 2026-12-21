import { Router } from "express";
import { requireIngestionToken } from "../../middleware/ingestionAuth";
import { validateRequest } from "../../middleware/validate";
import {
  ingestBatchController,
  ingestionStatsController,
  listRunsController,
  listSourcesController,
  syncSourcesController,
  workerHeartbeatController,
  workerStatusController
} from "./ingestion.controller";
import {
  ingestBatchBodySchema,
  listRunsQuerySchema,
  syncSourcesBodySchema,
  workerHeartbeatBodySchema
} from "./ingestion.schema";

export function createIngestionRouter(): Router {
  const router = Router();

  router.get("/sources", listSourcesController);

  router.post(
    "/sources/sync",
    requireIngestionToken,
    validateRequest({ body: syncSourcesBodySchema }),
    syncSourcesController
  );

  router.get(
    "/runs",
    validateRequest({ query: listRunsQuerySchema }),
    listRunsController
  );

  router.post(
    "/ingest",
    requireIngestionToken,
    validateRequest({ body: ingestBatchBodySchema }),
    ingestBatchController
  );

  router.post(
    "/heartbeat",
    requireIngestionToken,
    validateRequest({ body: workerHeartbeatBodySchema }),
    workerHeartbeatController
  );

  router.get("/worker-status", workerStatusController);

  router.get("/stats", ingestionStatsController);

  return router;
}

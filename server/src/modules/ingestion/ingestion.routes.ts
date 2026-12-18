import { Router } from "express";
import { requireIngestionToken } from "../../middleware/ingestionAuth";
import { validateRequest } from "../../middleware/validate";
import {
  ingestBatchController,
  listRunsController,
  listSourcesController,
  syncSourcesController
} from "./ingestion.controller";
import {
  ingestBatchBodySchema,
  listRunsQuerySchema,
  syncSourcesBodySchema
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

  return router;
}

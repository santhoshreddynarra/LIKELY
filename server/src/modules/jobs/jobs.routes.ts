import { Router } from "express";
import { requireAuth } from "../../middleware/auth";
import { validateRequest } from "../../middleware/validate";
import {
  getJobByIdController,
  getJobsController
} from "./jobs.controller";
import {
  jobIdentifierParamsSchema,
  listJobsQuerySchema
} from "./jobs.schema";

export function createJobsRouter(): Router {
  const router = Router();

  router.use(requireAuth);

  router.get(
    "/",
    validateRequest({ query: listJobsQuerySchema }),
    getJobsController
  );

  router.get(
    "/:identifier",
    validateRequest({ params: jobIdentifierParamsSchema }),
    getJobByIdController
  );

  return router;
}

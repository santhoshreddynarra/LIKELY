import { Router } from "express";
import { optionalAuth } from "../../middleware/auth";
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

  router.use(optionalAuth);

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

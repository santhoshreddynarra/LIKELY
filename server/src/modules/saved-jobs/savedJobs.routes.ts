import { Router } from "express";
import { requireAuth } from "../../middleware/auth";
import { validateRequest } from "../../middleware/validate";
import {
  listSavedJobsController,
  saveJobController,
  unsaveJobController
} from "./savedJobs.controller";
import {
  savedJobParamsSchema,
  saveJobBodySchema
} from "./savedJobs.schema";

export function createSavedJobsRouter(): Router {
  const router = Router();

  router.use(requireAuth);

  router.get("/", listSavedJobsController);

  router.post(
    "/:jobId",
    validateRequest({
      params: savedJobParamsSchema,
      body: saveJobBodySchema.optional()
    }),
    saveJobController
  );

  router.delete(
    "/:jobId",
    validateRequest({ params: savedJobParamsSchema }),
    unsaveJobController
  );

  return router;
}

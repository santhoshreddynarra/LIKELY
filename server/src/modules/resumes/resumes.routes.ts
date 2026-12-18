import { Router } from "express";
import { requireAuth } from "../../middleware/auth";
import { uploadRateLimiter } from "../../middleware/rateLimit";
import { uploadSingleResume } from "../../middleware/upload";
import { validateRequest } from "../../middleware/validate";
import {
  deleteResumeController,
  downloadResumeController,
  getResumeController,
  listResumesController,
  updateResumeController,
  uploadResumeController
} from "./resumes.controller";
import {
  resumeIdParamsSchema,
  updateResumeBodySchema,
  uploadResumeBodySchema
} from "./resumes.schema";

export function createResumesRouter(): Router {
  const router = Router();

  router.use(requireAuth);

  router.get("/", listResumesController);

  router.post(
    "/",
    uploadRateLimiter,
    uploadSingleResume,
    validateRequest({ body: uploadResumeBodySchema }),
    uploadResumeController
  );

  router.get(
    "/:id",
    validateRequest({ params: resumeIdParamsSchema }),
    getResumeController
  );

  router.patch(
    "/:id",
    validateRequest({
      params: resumeIdParamsSchema,
      body: updateResumeBodySchema
    }),
    updateResumeController
  );

  router.get(
    "/:id/download",
    validateRequest({ params: resumeIdParamsSchema }),
    downloadResumeController
  );

  router.delete(
    "/:id",
    validateRequest({ params: resumeIdParamsSchema }),
    deleteResumeController
  );

  return router;
}

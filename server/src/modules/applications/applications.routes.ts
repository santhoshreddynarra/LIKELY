import { Router } from "express";
import { requireAuth } from "../../middleware/auth";
import { validateRequest } from "../../middleware/validate";
import {
  addCustomQuestionController,
  deleteApplicationController,
  getApplicationController,
  listApplicationsController,
  prepareApplicationController,
  updateApplicationAnswersController,
  updateApplicationController
} from "./applications.controller";
import {
  addCustomQuestionBodySchema,
  applicationIdParamsSchema,
  listApplicationsQuerySchema,
  prepareApplicationBodySchema,
  updateApplicationAnswersBodySchema,
  updateApplicationBodySchema
} from "./applications.schema";

export function createApplicationsRouter(): Router {
  const router = Router();

  router.use(requireAuth);

  router.get(
    "/",
    validateRequest({ query: listApplicationsQuerySchema }),
    listApplicationsController
  );

  router.post(
    "/prepare",
    validateRequest({ body: prepareApplicationBodySchema }),
    prepareApplicationController
  );

  router.get(
    "/:id",
    validateRequest({ params: applicationIdParamsSchema }),
    getApplicationController
  );

  router.patch(
    "/:id",
    validateRequest({
      params: applicationIdParamsSchema,
      body: updateApplicationBodySchema
    }),
    updateApplicationController
  );

  router.patch(
    "/:id/answers",
    validateRequest({
      params: applicationIdParamsSchema,
      body: updateApplicationAnswersBodySchema
    }),
    updateApplicationAnswersController
  );

  router.post(
    "/:id/questions",
    validateRequest({
      params: applicationIdParamsSchema,
      body: addCustomQuestionBodySchema
    }),
    addCustomQuestionController
  );

  router.delete(
    "/:id",
    validateRequest({ params: applicationIdParamsSchema }),
    deleteApplicationController
  );

  return router;
}

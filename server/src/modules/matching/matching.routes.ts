import { Router } from "express";
import { requireAuth } from "../../middleware/auth";
import { validateRequest } from "../../middleware/validate";
import {
  getJobMatchController,
  getRecommendedMatchesController,
  recalculateMatchesController
} from "./matching.controller";
import {
  matchJobIdentifierParamsSchema,
  recalculateMatchesBodySchema,
  recommendedMatchesQuerySchema
} from "./matching.schema";

export function createMatchesRouter(): Router {
  const router = Router();

  router.use(requireAuth);

  router.get(
    "/recommended",
    validateRequest({ query: recommendedMatchesQuerySchema }),
    getRecommendedMatchesController
  );

  router.get(
    "/jobs/:identifier",
    validateRequest({ params: matchJobIdentifierParamsSchema }),
    getJobMatchController
  );

  router.post(
    "/recalculate",
    validateRequest({ body: recalculateMatchesBodySchema }),
    recalculateMatchesController
  );

  return router;
}

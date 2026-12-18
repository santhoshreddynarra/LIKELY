import { Router } from "express";
import { requireAuth } from "../../middleware/auth";
import { validateRequest } from "../../middleware/validate";
import {
  getProfileController,
  updateProfileController
} from "./profile.controller";
import { updateProfileBodySchema } from "./profile.schema";

export function createProfileRouter(): Router {
  const router = Router();

  router.use(requireAuth);

  router.get("/", getProfileController);

  router.put(
    "/",
    validateRequest({ body: updateProfileBodySchema }),
    updateProfileController
  );

  router.patch(
    "/",
    validateRequest({ body: updateProfileBodySchema }),
    updateProfileController
  );

  return router;
}

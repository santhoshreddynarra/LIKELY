import { Router } from "express";
import { requireAuth } from "../../middleware/auth";
import { authRateLimiter } from "../../middleware/rateLimit";
import { validateRequest } from "../../middleware/validate";
import {
  deleteAccountController,
  exportAccountDataController,
  getPrivacyController,
  loginController,
  logoutController,
  meController,
  registerController,
  updatePrivacyController
} from "./auth.controller";
import {
  deleteAccountBodySchema,
  loginBodySchema,
  registerBodySchema,
  updatePrivacyConsentBodySchema
} from "./auth.schema";

export function createAuthRouter(): Router {
  const router = Router();

  router.post(
    "/register",
    authRateLimiter,
    validateRequest({ body: registerBodySchema }),
    registerController
  );

  router.post(
    "/login",
    authRateLimiter,
    validateRequest({ body: loginBodySchema }),
    loginController
  );

  router.post("/logout", logoutController);

  router.get("/me", requireAuth, meController);

  router.get("/privacy", requireAuth, getPrivacyController);

  router.patch(
    "/privacy",
    requireAuth,
    validateRequest({ body: updatePrivacyConsentBodySchema }),
    updatePrivacyController
  );

  router.get("/account/export", requireAuth, exportAccountDataController);

  router.delete(
    "/account",
    authRateLimiter,
    requireAuth,
    validateRequest({ body: deleteAccountBodySchema }),
    deleteAccountController
  );

  return router;
}

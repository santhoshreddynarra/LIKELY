import { Router } from "express";
import { requireAuth } from "../../middleware/auth";
import { validateRequest } from "../../middleware/validate";
import {
  loginController,
  logoutController,
  meController,
  registerController
} from "./auth.controller";
import { loginBodySchema, registerBodySchema } from "./auth.schema";

export function createAuthRouter(): Router {
  const router = Router();

  router.post(
    "/register",
    validateRequest({ body: registerBodySchema }),
    registerController
  );

  router.post(
    "/login",
    validateRequest({ body: loginBodySchema }),
    loginController
  );

  router.post("/logout", logoutController);

  router.get("/me", requireAuth, meController);

  return router;
}

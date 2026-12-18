import { Router } from "express";
import { requireAuth } from "../../middleware/auth";
import { validateRequest } from "../../middleware/validate";
import {
  createSavedSearchController,
  deleteSavedSearchController,
  getAlertPreferencesController,
  listNotificationsController,
  listSavedSearchesController,
  markAllNotificationsReadController,
  markNotificationReadController,
  updateAlertPreferencesController,
  updateSavedSearchController
} from "./alerts.controller";
import {
  createSavedSearchBodySchema,
  listNotificationsQuerySchema,
  notificationIdParamsSchema,
  savedSearchIdParamsSchema,
  updateAlertPreferencesBodySchema,
  updateSavedSearchBodySchema
} from "./alerts.schema";

export function createAlertsRouter(): Router {
  const router = Router();

  router.use(requireAuth);

  // Notification history & read/unread actions
  router.get(
    "/notifications",
    validateRequest({ query: listNotificationsQuerySchema }),
    listNotificationsController
  );
  router.post("/notifications/read-all", markAllNotificationsReadController);
  router.patch(
    "/notifications/:id/read",
    validateRequest({ params: notificationIdParamsSchema }),
    markNotificationReadController
  );

  // Alert preferences (Email, Socket.IO real-time, Telegram opt-in, grad-year, threshold, caps)
  router.get("/preferences", getAlertPreferencesController);
  router.patch(
    "/preferences",
    validateRequest({ body: updateAlertPreferencesBodySchema }),
    updateAlertPreferencesController
  );

  // Saved job searches
  router.get("/saved-searches", listSavedSearchesController);
  router.post(
    "/saved-searches",
    validateRequest({ body: createSavedSearchBodySchema }),
    createSavedSearchController
  );
  router.patch(
    "/saved-searches/:id",
    validateRequest({
      params: savedSearchIdParamsSchema,
      body: updateSavedSearchBodySchema
    }),
    updateSavedSearchController
  );
  router.delete(
    "/saved-searches/:id",
    validateRequest({ params: savedSearchIdParamsSchema }),
    deleteSavedSearchController
  );

  return router;
}

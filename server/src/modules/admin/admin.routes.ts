import { Router } from "express";
import { requireAdmin, requireAuth } from "../../middleware/auth";
import { validateRequest } from "../../middleware/validate";
import {
  getAdminJobController,
  getAdminOverviewController,
  listAdminAuditLogsController,
  listAdminFetchRunsController,
  listAdminJobsController,
  listAdminSourcesController,
  retryAdminSourceController,
  reviewAdminJobController,
  triggerAdminIngestionController,
  updateAdminSourceController
} from "./admin.controller";
import {
  adminIdParamsSchema,
  listAdminAuditLogsQuerySchema,
  listAdminFetchRunsQuerySchema,
  listAdminJobsQuerySchema,
  reviewAdminJobBodySchema,
  updateAdminSourceBodySchema
} from "./admin.schema";

export function createAdminRouter(): Router {
  const router = Router();

  // Strictly enforce session authentication AND ADMIN role on every route
  router.use(requireAuth, requireAdmin);

  router.get("/overview", getAdminOverviewController);

  router.get("/sources", listAdminSourcesController);
  router.patch(
    "/sources/:id",
    validateRequest({
      params: adminIdParamsSchema,
      body: updateAdminSourceBodySchema
    }),
    updateAdminSourceController
  );
  router.post(
    "/sources/:id/retry",
    validateRequest({ params: adminIdParamsSchema }),
    retryAdminSourceController
  );

  router.get(
    "/fetch-runs",
    validateRequest({ query: listAdminFetchRunsQuerySchema }),
    listAdminFetchRunsController
  );

  router.get(
    "/jobs",
    validateRequest({ query: listAdminJobsQuerySchema }),
    listAdminJobsController
  );
  router.get(
    "/jobs/:id",
    validateRequest({ params: adminIdParamsSchema }),
    getAdminJobController
  );
  router.patch(
    "/jobs/:id/review",
    validateRequest({
      params: adminIdParamsSchema,
      body: reviewAdminJobBodySchema
    }),
    reviewAdminJobController
  );

  router.get(
    "/audit-logs",
    validateRequest({ query: listAdminAuditLogsQuerySchema }),
    listAdminAuditLogsController
  );

  router.post("/ingestion/trigger", triggerAdminIngestionController);

  return router;
}

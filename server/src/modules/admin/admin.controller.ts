import type { Request, Response } from "express";
import { getAuthUser } from "../../middleware/auth";
import { getValidated } from "../../middleware/validate";
import { sendSuccess } from "../../utils/apiResponse";
import type {
  AdminIdParams,
  ListAdminAuditLogsQuery,
  ListAdminFetchRunsQuery,
  ListAdminJobsQuery,
  ReviewAdminJobBody,
  UpdateAdminSourceBody
} from "./admin.schema";
import {
  getAdminJobById,
  getAdminOverviewStats,
  listAdminAuditLogs,
  listAdminFetchRuns,
  listAdminJobs,
  listAdminSources,
  retryAdminSource,
  reviewAdminJob,
  triggerAdminRapidApiIngestion,
  updateAdminSource
} from "./admin.service";

export async function getAdminOverviewController(
  _req: Request,
  res: Response
): Promise<Response> {
  const stats = await getAdminOverviewStats();
  return sendSuccess(res, stats, 200);
}

export async function listAdminSourcesController(
  _req: Request,
  res: Response
): Promise<Response> {
  const sources = await listAdminSources();
  return sendSuccess(res, sources, 200);
}

export async function updateAdminSourceController(
  _req: Request,
  res: Response
): Promise<Response> {
  const adminUser = getAuthUser(res);
  const { params, body } = getValidated<
    UpdateAdminSourceBody,
    unknown,
    AdminIdParams
  >(res);
  const updated = await updateAdminSource(adminUser.id, params.id, body);
  return sendSuccess(res, updated, 200);
}

export async function retryAdminSourceController(
  _req: Request,
  res: Response
): Promise<Response> {
  const adminUser = getAuthUser(res);
  const { params } = getValidated<unknown, unknown, AdminIdParams>(res);
  const result = await retryAdminSource(adminUser.id, params.id);
  return sendSuccess(res, result, 200);
}

export async function listAdminFetchRunsController(
  _req: Request,
  res: Response
): Promise<Response> {
  const { query } = getValidated<unknown, ListAdminFetchRunsQuery>(res);
  const runs = await listAdminFetchRuns(query);
  return sendSuccess(res, runs, 200);
}

export async function listAdminJobsController(
  _req: Request,
  res: Response
): Promise<Response> {
  const { query } = getValidated<unknown, ListAdminJobsQuery>(res);
  const { items, meta } = await listAdminJobs(query);
  return sendSuccess(res, items, 200, meta);
}

export async function getAdminJobController(
  _req: Request,
  res: Response
): Promise<Response> {
  const { params } = getValidated<unknown, unknown, AdminIdParams>(res);
  const job = await getAdminJobById(params.id);
  return sendSuccess(res, job, 200);
}

export async function reviewAdminJobController(
  _req: Request,
  res: Response
): Promise<Response> {
  const adminUser = getAuthUser(res);
  const { params, body } = getValidated<
    ReviewAdminJobBody,
    unknown,
    AdminIdParams
  >(res);
  const updated = await reviewAdminJob(adminUser.id, params.id, body);
  return sendSuccess(res, updated, 200);
}

export async function listAdminAuditLogsController(
  _req: Request,
  res: Response
): Promise<Response> {
  const { query } = getValidated<unknown, ListAdminAuditLogsQuery>(res);
  const { items, meta } = await listAdminAuditLogs(query);
  return sendSuccess(res, items, 200, meta);
}

export async function triggerAdminIngestionController(
  _req: Request,
  res: Response
): Promise<Response> {
  const adminUser = getAuthUser(res);
  const result = await triggerAdminRapidApiIngestion(adminUser.id);
  return sendSuccess(res, result, 200);
}

import type { Request, Response } from "express";
import { getValidated } from "../../middleware/validate";
import { sendSuccess } from "../../utils/apiResponse";
import type {
  IngestBatchBody,
  ListRunsQuery,
  SyncSourcesBody,
  WorkerHeartbeatBody
} from "./ingestion.schema";
import {
  getLiveIngestionStats,
  listIngestionRuns,
  listIngestionSources,
  processIngestionBatch,
  syncIngestionSources
} from "./ingestion.service";
import {
  getWorkerMonitorStatus,
  recordWorkerHeartbeat
} from "./workerMonitor";

export async function syncSourcesController(
  _req: Request,
  res: Response
): Promise<Response> {
  const { body } = getValidated<SyncSourcesBody>(res);
  const sources = await syncIngestionSources(body);
  return sendSuccess(res, sources, 200);
}

export async function listSourcesController(
  _req: Request,
  res: Response
): Promise<Response> {
  const sources = await listIngestionSources();
  return sendSuccess(res, sources, 200);
}

export async function ingestBatchController(
  _req: Request,
  res: Response
): Promise<Response> {
  const { body } = getValidated<IngestBatchBody>(res);
  const result = await processIngestionBatch(body);
  return sendSuccess(res, result, 200);
}

export async function listRunsController(
  _req: Request,
  res: Response
): Promise<Response> {
  const { query } = getValidated<unknown, ListRunsQuery>(res);
  const runs = await listIngestionRuns(query);
  return sendSuccess(res, runs, 200);
}

export async function workerHeartbeatController(
  _req: Request,
  res: Response
): Promise<Response> {
  const { body } = getValidated<WorkerHeartbeatBody>(res);
  const recorded = await recordWorkerHeartbeat(body);
  return sendSuccess(res, recorded, 200);
}

export async function workerStatusController(
  _req: Request,
  res: Response
): Promise<Response> {
  const status = await getWorkerMonitorStatus();
  return sendSuccess(res, status, 200);
}

export async function ingestionStatsController(
  _req: Request,
  res: Response
): Promise<Response> {
  const stats = await getLiveIngestionStats();
  return sendSuccess(res, stats, 200);
}

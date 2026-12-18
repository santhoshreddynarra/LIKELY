import type { Request, Response } from "express";
import { getValidated } from "../../middleware/validate";
import { sendSuccess } from "../../utils/apiResponse";
import type {
  IngestBatchBody,
  ListRunsQuery,
  SyncSourcesBody
} from "./ingestion.schema";
import {
  listIngestionRuns,
  listIngestionSources,
  processIngestionBatch,
  syncIngestionSources
} from "./ingestion.service";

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

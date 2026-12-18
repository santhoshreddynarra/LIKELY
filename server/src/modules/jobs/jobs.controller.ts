import type { Request, Response } from "express";
import { getValidated } from "../../middleware/validate";
import { sendSuccess } from "../../utils/apiResponse";
import type { JobIdentifierParams, ListJobsQuery } from "./jobs.schema";
import { getJobByIdentifier, listActiveJobs } from "./jobs.service";

export async function getJobsController(_req: Request, res: Response): Promise<Response> {
  const { query } = getValidated<unknown, ListJobsQuery>(res);
  const { items, meta } = await listActiveJobs(query);
  return sendSuccess(res, items, 200, meta);
}

export async function getJobByIdController(_req: Request, res: Response): Promise<Response> {
  const { params } = getValidated<unknown, unknown, JobIdentifierParams>(res);
  const job = await getJobByIdentifier(params.identifier);
  return sendSuccess(res, job, 200);
}

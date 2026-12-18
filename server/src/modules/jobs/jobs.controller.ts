import type { Request, Response } from "express";
import { getOptionalAuthUser } from "../../middleware/auth";
import { getValidated } from "../../middleware/validate";
import { sendSuccess } from "../../utils/apiResponse";
import type { JobIdentifierParams, ListJobsQuery } from "./jobs.schema";
import { getJobByIdentifier, listActiveJobs } from "./jobs.service";

export async function getJobsController(_req: Request, res: Response): Promise<Response> {
  const { query } = getValidated<unknown, ListJobsQuery>(res);
  const authUser = getOptionalAuthUser(res);
  const { items, meta } = await listActiveJobs(query, authUser);
  return sendSuccess(res, items, 200, meta);
}

export async function getJobByIdController(_req: Request, res: Response): Promise<Response> {
  const { params } = getValidated<unknown, unknown, JobIdentifierParams>(res);
  const authUser = getOptionalAuthUser(res);
  const job = await getJobByIdentifier(params.identifier, authUser);
  return sendSuccess(res, job, 200);
}

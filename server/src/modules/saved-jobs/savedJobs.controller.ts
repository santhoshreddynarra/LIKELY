import type { Request, Response } from "express";
import { getAuthUser } from "../../middleware/auth";
import { getValidated } from "../../middleware/validate";
import { sendSuccess } from "../../utils/apiResponse";
import type { SavedJobParams, SaveJobBody } from "./savedJobs.schema";
import {
  listSavedJobsForUser,
  saveJobForUser,
  unsaveJobForUser
} from "./savedJobs.service";

export async function listSavedJobsController(
  _req: Request,
  res: Response
): Promise<Response> {
  const user = getAuthUser(res);
  const items = await listSavedJobsForUser(user.id);
  return sendSuccess(res, items, 200);
}

export async function saveJobController(
  _req: Request,
  res: Response
): Promise<Response> {
  const user = getAuthUser(res);
  const { params, body } = getValidated<SaveJobBody | undefined, unknown, SavedJobParams>(res);
  const result = await saveJobForUser(user.id, params.jobId, body?.notes);
  return sendSuccess(res, result, 200);
}

export async function unsaveJobController(
  _req: Request,
  res: Response
): Promise<Response> {
  const user = getAuthUser(res);
  const { params } = getValidated<unknown, unknown, SavedJobParams>(res);
  const result = await unsaveJobForUser(user.id, params.jobId);
  return sendSuccess(res, result, 200);
}

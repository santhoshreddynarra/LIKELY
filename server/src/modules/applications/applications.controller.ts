import type { Request, Response } from "express";
import { getAuthUser } from "../../middleware/auth";
import { getValidated } from "../../middleware/validate";
import { sendSuccess } from "../../utils/apiResponse";
import type {
  AddCustomQuestionBody,
  ApplicationIdParams,
  ListApplicationsQuery,
  PrepareApplicationBody,
  UpdateApplicationAnswersBody,
  UpdateApplicationBody
} from "./applications.schema";
import {
  addCustomQuestionToApplication,
  deleteApplicationForUser,
  getApplicationByIdForUser,
  listApplicationsForUser,
  prepareApplicationForUser,
  updateApplicationAnswersForUser,
  updateApplicationForUser
} from "./applications.service";

export async function listApplicationsController(
  _req: Request,
  res: Response
): Promise<Response> {
  const authUser = getAuthUser(res);
  const { query } = getValidated<unknown, ListApplicationsQuery>(res);
  const payload = await listApplicationsForUser(authUser.id, query);
  return sendSuccess(res, payload, 200);
}

export async function prepareApplicationController(
  _req: Request,
  res: Response
): Promise<Response> {
  const authUser = getAuthUser(res);
  const { body } = getValidated<PrepareApplicationBody>(res);
  const created = await prepareApplicationForUser(authUser.id, body);
  return sendSuccess(res, created, 200);
}

export async function getApplicationController(
  _req: Request,
  res: Response
): Promise<Response> {
  const authUser = getAuthUser(res);
  const { params } = getValidated<unknown, unknown, ApplicationIdParams>(res);
  const payload = await getApplicationByIdForUser(authUser.id, params.id);
  return sendSuccess(res, payload, 200);
}

export async function updateApplicationController(
  _req: Request,
  res: Response
): Promise<Response> {
  const authUser = getAuthUser(res);
  const { params, body } = getValidated<
    UpdateApplicationBody,
    unknown,
    ApplicationIdParams
  >(res);
  const updated = await updateApplicationForUser(authUser.id, params.id, body);
  return sendSuccess(res, updated, 200);
}

export async function updateApplicationAnswersController(
  _req: Request,
  res: Response
): Promise<Response> {
  const authUser = getAuthUser(res);
  const { params, body } = getValidated<
    UpdateApplicationAnswersBody,
    unknown,
    ApplicationIdParams
  >(res);
  const updated = await updateApplicationAnswersForUser(
    authUser.id,
    params.id,
    body
  );
  return sendSuccess(res, updated, 200);
}

export async function addCustomQuestionController(
  _req: Request,
  res: Response
): Promise<Response> {
  const authUser = getAuthUser(res);
  const { params, body } = getValidated<
    AddCustomQuestionBody,
    unknown,
    ApplicationIdParams
  >(res);
  const updated = await addCustomQuestionToApplication(
    authUser.id,
    params.id,
    body
  );
  return sendSuccess(res, updated, 201);
}

export async function deleteApplicationController(
  _req: Request,
  res: Response
): Promise<Response> {
  const authUser = getAuthUser(res);
  const { params } = getValidated<unknown, unknown, ApplicationIdParams>(res);
  const deleted = await deleteApplicationForUser(authUser.id, params.id);
  return sendSuccess(res, deleted, 200);
}

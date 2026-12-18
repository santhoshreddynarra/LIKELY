import type { Request, Response } from "express";
import { getAuthUser } from "../../middleware/auth";
import { getValidated } from "../../middleware/validate";
import { sendSuccess } from "../../utils/apiResponse";
import type {
  CreateSavedSearchBody,
  ListNotificationsQuery,
  NotificationIdParams,
  SavedSearchIdParams,
  UpdateAlertPreferencesBody,
  UpdateSavedSearchBody
} from "./alerts.schema";
import {
  createSavedSearchForUser,
  deleteSavedSearchForUser,
  getAlertPreferencesForUser,
  listNotificationsForUser,
  listSavedSearchesForUser,
  markAllNotificationsReadForUser,
  markNotificationReadForUser,
  updateAlertPreferencesForUser,
  updateSavedSearchForUser
} from "./alerts.service";

export async function listNotificationsController(
  _req: Request,
  res: Response
): Promise<Response> {
  const authUser = getAuthUser(res);
  const { query } = getValidated<unknown, ListNotificationsQuery>(res);
  const { payload, meta } = await listNotificationsForUser(authUser.id, query);
  return sendSuccess(res, payload, 200, meta);
}

export async function markNotificationReadController(
  _req: Request,
  res: Response
): Promise<Response> {
  const authUser = getAuthUser(res);
  const { params } = getValidated<unknown, unknown, NotificationIdParams>(res);
  const updated = await markNotificationReadForUser(authUser.id, params.id);
  return sendSuccess(res, updated, 200);
}

export async function markAllNotificationsReadController(
  _req: Request,
  res: Response
): Promise<Response> {
  const authUser = getAuthUser(res);
  const result = await markAllNotificationsReadForUser(authUser.id);
  return sendSuccess(res, result, 200);
}

export async function getAlertPreferencesController(
  _req: Request,
  res: Response
): Promise<Response> {
  const authUser = getAuthUser(res);
  const pref = await getAlertPreferencesForUser(authUser.id);
  return sendSuccess(res, pref, 200);
}

export async function updateAlertPreferencesController(
  _req: Request,
  res: Response
): Promise<Response> {
  const authUser = getAuthUser(res);
  const { body } = getValidated<UpdateAlertPreferencesBody>(res);
  const updated = await updateAlertPreferencesForUser(authUser.id, body);
  return sendSuccess(res, updated, 200);
}

export async function listSavedSearchesController(
  _req: Request,
  res: Response
): Promise<Response> {
  const authUser = getAuthUser(res);
  const searches = await listSavedSearchesForUser(authUser.id);
  return sendSuccess(res, searches, 200);
}

export async function createSavedSearchController(
  _req: Request,
  res: Response
): Promise<Response> {
  const authUser = getAuthUser(res);
  const { body } = getValidated<CreateSavedSearchBody>(res);
  const created = await createSavedSearchForUser(authUser.id, body);
  return sendSuccess(res, created, 201);
}

export async function updateSavedSearchController(
  _req: Request,
  res: Response
): Promise<Response> {
  const authUser = getAuthUser(res);
  const { params, body } = getValidated<
    UpdateSavedSearchBody,
    unknown,
    SavedSearchIdParams
  >(res);
  const updated = await updateSavedSearchForUser(authUser.id, params.id, body);
  return sendSuccess(res, updated, 200);
}

export async function deleteSavedSearchController(
  _req: Request,
  res: Response
): Promise<Response> {
  const authUser = getAuthUser(res);
  const { params } = getValidated<unknown, unknown, SavedSearchIdParams>(res);
  const deleted = await deleteSavedSearchForUser(authUser.id, params.id);
  return sendSuccess(res, deleted, 200);
}

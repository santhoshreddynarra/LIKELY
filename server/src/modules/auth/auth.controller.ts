import type { Request, Response } from "express";
import { getAuthUser } from "../../middleware/auth";
import { getValidated } from "../../middleware/validate";
import {
  clearSessionCookie,
  setSessionCookie
} from "../../services/authToken";
import { sendSuccess } from "../../utils/apiResponse";
import type {
  DeleteAccountBody,
  LoginBody,
  RegisterBody,
  UpdatePrivacyConsentBody
} from "./auth.schema";
import {
  deleteStudentAccount,
  exportStudentAccountData,
  getPrivacyConsentSummary,
  getStudentAccountById,
  loginStudent,
  registerStudent,
  updatePrivacyConsent
} from "./auth.service";

export async function registerController(
  _req: Request,
  res: Response
): Promise<Response> {
  const { body } = getValidated<RegisterBody>(res);
  const { account, token } = await registerStudent(body);

  setSessionCookie(res, token);
  return sendSuccess(res, account, 201);
}

export async function loginController(
  _req: Request,
  res: Response
): Promise<Response> {
  const { body } = getValidated<LoginBody>(res);
  const { account, token } = await loginStudent(body);

  setSessionCookie(res, token);
  return sendSuccess(res, account, 200);
}

export async function logoutController(
  _req: Request,
  res: Response
): Promise<Response> {
  clearSessionCookie(res);
  return sendSuccess(res, { loggedOut: true }, 200);
}

export async function meController(
  _req: Request,
  res: Response
): Promise<Response> {
  const authUser = getAuthUser(res);
  const account = await getStudentAccountById(authUser.id);
  return sendSuccess(res, account, 200);
}

export async function getPrivacyController(
  _req: Request,
  res: Response
): Promise<Response> {
  const authUser = getAuthUser(res);
  const summary = await getPrivacyConsentSummary(authUser.id);
  return sendSuccess(res, summary, 200);
}

export async function updatePrivacyController(
  _req: Request,
  res: Response
): Promise<Response> {
  const authUser = getAuthUser(res);
  const { body } = getValidated<UpdatePrivacyConsentBody>(res);
  const summary = await updatePrivacyConsent(authUser.id, body);
  return sendSuccess(res, summary, 200);
}

export async function exportAccountDataController(
  _req: Request,
  res: Response
): Promise<Response> {
  const authUser = getAuthUser(res);
  const exported = await exportStudentAccountData(authUser.id);
  return sendSuccess(res, exported, 200);
}

export async function deleteAccountController(
  _req: Request,
  res: Response
): Promise<Response> {
  const authUser = getAuthUser(res);
  const { body } = getValidated<DeleteAccountBody>(res);
  const result = await deleteStudentAccount(authUser.id, body);
  clearSessionCookie(res);
  return sendSuccess(res, result, 200);
}

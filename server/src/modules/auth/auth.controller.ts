import type { Request, Response } from "express";
import { getAuthUser } from "../../middleware/auth";
import { getValidated } from "../../middleware/validate";
import {
  clearSessionCookie,
  setSessionCookie
} from "../../services/authToken";
import { sendSuccess } from "../../utils/apiResponse";
import type { LoginBody, RegisterBody } from "./auth.schema";
import {
  getStudentAccountById,
  loginStudent,
  registerStudent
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

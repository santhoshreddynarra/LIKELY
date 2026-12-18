import type { Request, Response } from "express";
import { getAuthUser } from "../../middleware/auth";
import { getValidated } from "../../middleware/validate";
import { sendSuccess } from "../../utils/apiResponse";
import type { UpdateProfileBody } from "./profile.schema";
import {
  getStudentProfileByUserId,
  updateStudentProfileByUserId
} from "./profile.service";

export async function getProfileController(
  _req: Request,
  res: Response
): Promise<Response> {
  const authUser = getAuthUser(res);
  const account = await getStudentProfileByUserId(authUser.id);
  return sendSuccess(res, account, 200);
}

export async function updateProfileController(
  _req: Request,
  res: Response
): Promise<Response> {
  const authUser = getAuthUser(res);
  const { body } = getValidated<UpdateProfileBody>(res);
  const updatedAccount = await updateStudentProfileByUserId(authUser.id, body);
  return sendSuccess(res, updatedAccount, 200);
}

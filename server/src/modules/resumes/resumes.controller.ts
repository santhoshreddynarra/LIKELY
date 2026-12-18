import type { Request, Response } from "express";
import { getAuthUser } from "../../middleware/auth";
import { getValidated } from "../../middleware/validate";
import { sendSuccess } from "../../utils/apiResponse";
import type {
  ResumeIdParams,
  UpdateResumeBody,
  UploadResumeBody
} from "./resumes.schema";
import {
  deleteResumeForUser,
  downloadResumeForUser,
  getResumeForUser,
  listResumesForUser,
  updateResumeForUser,
  uploadAndParseResume
} from "./resumes.service";

export async function listResumesController(
  _req: Request,
  res: Response
): Promise<Response> {
  const user = getAuthUser(res);
  const items = await listResumesForUser(user.id);
  return sendSuccess(res, items, 200);
}

export async function getResumeController(
  _req: Request,
  res: Response
): Promise<Response> {
  const user = getAuthUser(res);
  const { params } = getValidated<unknown, unknown, ResumeIdParams>(res);
  const resume = await getResumeForUser(user.id, params.id);
  return sendSuccess(res, resume, 200);
}

export async function uploadResumeController(
  req: Request,
  res: Response
): Promise<Response> {
  const user = getAuthUser(res);
  const { body } = getValidated<UploadResumeBody>(res);
  const created = await uploadAndParseResume(user.id, req.file, body);
  return sendSuccess(res, created, 201);
}

export async function updateResumeController(
  _req: Request,
  res: Response
): Promise<Response> {
  const user = getAuthUser(res);
  const { params, body } = getValidated<
    UpdateResumeBody,
    unknown,
    ResumeIdParams
  >(res);
  const updated = await updateResumeForUser(user.id, params.id, body);
  return sendSuccess(res, updated, 200);
}

export async function downloadResumeController(
  _req: Request,
  res: Response
): Promise<Response> {
  const user = getAuthUser(res);
  const { params } = getValidated<unknown, unknown, ResumeIdParams>(res);
  const file = await downloadResumeForUser(user.id, params.id);

  res.setHeader("Content-Type", file.mimeType);
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${file.fileName.replace(/"/g, "")}"`
  );
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "private, no-store");
  return res.status(200).send(file.buffer);
}

export async function deleteResumeController(
  _req: Request,
  res: Response
): Promise<Response> {
  const user = getAuthUser(res);
  const { params } = getValidated<unknown, unknown, ResumeIdParams>(res);
  const result = await deleteResumeForUser(user.id, params.id);
  return sendSuccess(res, result, 200);
}

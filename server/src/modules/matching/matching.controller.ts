import type { Request, Response } from "express";
import { getAuthUser } from "../../middleware/auth";
import { getValidated } from "../../middleware/validate";
import { sendSuccess } from "../../utils/apiResponse";
import type {
  MatchJobIdentifierParams,
  RecalculateMatchesBody,
  RecommendedMatchesQuery
} from "./matching.schema";
import {
  getMatchForJobIdentifier,
  getRecommendedMatchesForUser,
  recalculateMatchesForUser
} from "./matching.service";

export async function getRecommendedMatchesController(
  _req: Request,
  res: Response
): Promise<Response> {
  const authUser = getAuthUser(res);
  const { query } = getValidated<unknown, RecommendedMatchesQuery>(res);
  const { payload, meta } = await getRecommendedMatchesForUser(
    authUser.id,
    query
  );
  return sendSuccess(res, payload, 200, meta);
}

export async function getJobMatchController(
  _req: Request,
  res: Response
): Promise<Response> {
  const authUser = getAuthUser(res);
  const { params } =
    getValidated<unknown, unknown, MatchJobIdentifierParams>(res);
  const result = await getMatchForJobIdentifier(authUser.id, params.identifier);
  return sendSuccess(res, result, 200);
}

export async function recalculateMatchesController(
  _req: Request,
  res: Response
): Promise<Response> {
  const authUser = getAuthUser(res);
  const { body } = getValidated<RecalculateMatchesBody>(res);
  const result = await recalculateMatchesForUser(authUser.id, {
    jobIds: body.jobIds
  });
  return sendSuccess(res, result, 200);
}

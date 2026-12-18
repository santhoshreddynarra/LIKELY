import type {
  ApiErrorResponse,
  ApiSuccessResponse,
  PaginationMeta
} from "@likely/shared";
import type { Response } from "express";

export function buildSuccessResponse<T>(
  data: T,
  options?: { meta?: PaginationMeta; requestId?: string }
): ApiSuccessResponse<T> {
  return {
    success: true,
    data,
    ...(options?.meta ? { meta: options.meta } : {}),
    ...(options?.requestId ? { requestId: options.requestId } : {})
  };
}

export function buildErrorResponse(
  code: string,
  message: string,
  options?: { details?: unknown; requestId?: string }
): ApiErrorResponse {
  return {
    success: false,
    error: {
      code,
      message,
      ...(options?.details !== undefined ? { details: options.details } : {})
    },
    ...(options?.requestId ? { requestId: options.requestId } : {})
  };
}

export function sendSuccess<T>(
  res: Response,
  data: T,
  statusCode = 200,
  meta?: PaginationMeta
): Response {
  const requestId = res.locals.requestId as string | undefined;
  return res
    .status(statusCode)
    .json(buildSuccessResponse(data, { meta, requestId }));
}

export function sendError(
  res: Response,
  statusCode: number,
  code: string,
  message: string,
  details?: unknown
): Response {
  const requestId = res.locals.requestId as string | undefined;
  return res
    .status(statusCode)
    .json(buildErrorResponse(code, message, { details, requestId }));
}

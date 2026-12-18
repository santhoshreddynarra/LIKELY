import { Prisma } from "@prisma/client";
import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { getEnv } from "../config/env";
import { getLogger } from "../config/logger";
import { captureServerException } from "../services/errorTracker";
import { sendError } from "../utils/apiResponse";
import { AppError } from "../utils/appError";

export function notFoundHandler(req: Request, res: Response): Response {
  return sendError(
    res,
    404,
    "ROUTE_NOT_FOUND",
    `Route ${req.method} ${req.originalUrl} does not exist`
  );
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): Response {
  const logger = getLogger();
  const env = getEnv();
  const requestId = res.locals.requestId as string | undefined;

  if (err instanceof AppError) {
    if (err.statusCode >= 500) {
      logger.error({ err, requestId, path: req.originalUrl }, err.message);
      captureServerException(err, {
        requestId,
        path: req.originalUrl,
        method: req.method,
        statusCode: err.statusCode
      });
    } else {
      logger.warn(
        { code: err.code, requestId, path: req.originalUrl },
        err.message
      );
    }

    return sendError(res, err.statusCode, err.code, err.message, err.details);
  }

  if (err instanceof ZodError) {
    return sendError(
      res,
      422,
      "VALIDATION_ERROR",
      "Validation failed",
      err.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message
      }))
    );
  }

  if (
    err instanceof SyntaxError &&
    "status" in err &&
    (err as { status?: number }).status === 400
  ) {
    return sendError(res, 400, "INVALID_JSON", "Malformed JSON request body");
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      return sendError(
        res,
        409,
        "UNIQUE_CONSTRAINT_VIOLATION",
        "A record with the same unique identifier already exists"
      );
    }
    if (err.code === "P2025") {
      return sendError(res, 404, "RECORD_NOT_FOUND", "Requested record was not found");
    }
  }

  logger.error({ err, requestId, path: req.originalUrl }, "Unhandled server error");
  captureServerException(err, {
    requestId,
    path: req.originalUrl,
    method: req.method,
    statusCode: 500
  });

  const message =
    env.NODE_ENV === "production"
      ? "An unexpected internal error occurred"
      : err instanceof Error
        ? err.message
        : "An unexpected internal error occurred";

  return sendError(res, 500, "INTERNAL_SERVER_ERROR", message);
}

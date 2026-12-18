import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { getEnv } from "../config/env";
import { UnauthorizedError } from "../utils/appError";

function safeTokenEquals(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

export function requireIngestionToken(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  const env = getEnv();
  if (!env.INGESTION_API_KEY) {
    next(
      new UnauthorizedError(
        "Ingestion API authentication is not configured",
        "INGESTION_AUTH_UNCONFIGURED"
      )
    );
    return;
  }

  const headerToken = req.header("x-ingestion-token")?.trim();
  const bearerHeader = req.header("authorization");
  const bearerToken = bearerHeader?.startsWith("Bearer ")
    ? bearerHeader.slice(7).trim()
    : undefined;

  const provided = headerToken || bearerToken;

  if (!provided || !safeTokenEquals(provided, env.INGESTION_API_KEY)) {
    next(
      new UnauthorizedError(
        "Invalid or missing ingestion service token",
        "INVALID_INGESTION_TOKEN"
      )
    );
    return;
  }

  next();
}

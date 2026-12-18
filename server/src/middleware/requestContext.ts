import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { getLogger } from "../config/logger";

export function requestContextMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const incomingId = req.header("x-request-id");
  const requestId =
    incomingId && incomingId.trim().length > 0
      ? incomingId.trim()
      : crypto.randomUUID();

  res.locals.requestId = requestId;
  res.setHeader("X-Request-Id", requestId);

  const startedAt = process.hrtime.bigint();
  const logger = getLogger();

  res.on("finish", () => {
    const durationMs =
      Number(process.hrtime.bigint() - startedAt) / 1_000_000;

    logger.info(
      {
        requestId,
        method: req.method,
        path: req.originalUrl,
        statusCode: res.statusCode,
        durationMs: Number(durationMs.toFixed(2))
      },
      "HTTP request completed"
    );
  });

  next();
}

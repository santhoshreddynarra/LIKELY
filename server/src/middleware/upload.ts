import type { NextFunction, Request, Response } from "express";
import multer from "multer";
import { getEnv } from "../config/env";
import { AppError } from "../utils/appError";

export function uploadSingleResume(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const env = getEnv();
  const maxBytes = env.RESUME_MAX_SIZE_MB * 1024 * 1024;

  const uploader = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: maxBytes,
      files: 1
    }
  }).single("file");

  uploader(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }

    if (err instanceof multer.MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") {
        next(
          new AppError(
            `Resume exceeds maximum allowed size of ${env.RESUME_MAX_SIZE_MB} MB`,
            {
              statusCode: 413,
              code: "FILE_TOO_LARGE"
            }
          )
        );
        return;
      }

      next(
        new AppError(`Upload error: ${err.message}`, {
          statusCode: 400,
          code: "UPLOAD_ERROR"
        })
      );
      return;
    }

    next(err);
  });
}

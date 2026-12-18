import path from "node:path";
import { AppError } from "./appError";

export type SupportedResumeExtension = ".pdf" | ".docx";

const PDF_MIME = "application/pdf";
const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const ALLOWED_MIMES_BY_EXT: Record<SupportedResumeExtension, Set<string>> = {
  ".pdf": new Set([PDF_MIME, "application/x-pdf", "application/octet-stream"]),
  ".docx": new Set([DOCX_MIME, "application/zip", "application/octet-stream"])
};

export interface ValidatedResumeUpload {
  extension: SupportedResumeExtension;
  canonicalMimeType: string;
  sanitizedFileName: string;
  sizeBytes: number;
  buffer: Buffer;
}

export function sanitizeOriginalFileName(rawName: string): string {
  const base = path.basename(rawName || "resume").replace(/\0/g, "");
  const cleaned = base
    .replace(/[^\w.\-() ]+/g, "_")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.slice(0, 140) || "resume";
}

function hasPdfMagicBytes(buffer: Buffer): boolean {
  const head = buffer.subarray(0, 1024).toString("latin1");
  return head.includes("%PDF-");
}

function hasZipMagicBytes(buffer: Buffer): boolean {
  return (
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04
  );
}

export function validateResumeFile(
  file: Express.Multer.File | undefined,
  maxBytes: number
): ValidatedResumeUpload {
  if (!file) {
    throw new AppError("Please attach a PDF or DOCX resume file", {
      statusCode: 400,
      code: "RESUME_FILE_REQUIRED"
    });
  }

  if (!file.buffer || file.size === 0 || file.buffer.length === 0) {
    throw new AppError("Uploaded resume file is empty (0 bytes)", {
      statusCode: 422,
      code: "EMPTY_RESUME_FILE"
    });
  }

  if (file.size > maxBytes) {
    throw new AppError(
      `Resume exceeds maximum allowed size of ${Math.round(maxBytes / (1024 * 1024))} MB`,
      {
        statusCode: 413,
        code: "FILE_TOO_LARGE"
      }
    );
  }

  const sanitizedFileName = sanitizeOriginalFileName(file.originalname);
  const ext = path.extname(sanitizedFileName).toLowerCase();

  if (ext !== ".pdf" && ext !== ".docx") {
    throw new AppError(
      `Unsupported file format '${ext || "(none)"}'. Only PDF (.pdf) and Word (.docx) resumes are supported.`,
      {
        statusCode: 415,
        code: "UNSUPPORTED_FILE_TYPE"
      }
    );
  }

  const mimeLower = (file.mimetype || "").toLowerCase();
  if (mimeLower && !ALLOWED_MIMES_BY_EXT[ext].has(mimeLower)) {
    throw new AppError(
      `Unsupported MIME type '${file.mimetype}' for ${ext} resume upload.`,
      {
        statusCode: 415,
        code: "UNSUPPORTED_FILE_TYPE"
      }
    );
  }

  if (ext === ".pdf" && !hasPdfMagicBytes(file.buffer)) {
    throw new AppError(
      "File does not appear to be a valid PDF document (invalid %PDF- header).",
      {
        statusCode: 422,
        code: "MALFORMED_RESUME_FILE"
      }
    );
  }

  if (ext === ".docx" && !hasZipMagicBytes(file.buffer)) {
    throw new AppError(
      "File does not appear to be a valid DOCX document (invalid OOXML archive header).",
      {
        statusCode: 422,
        code: "MALFORMED_RESUME_FILE"
      }
    );
  }

  return {
    extension: ext,
    canonicalMimeType: ext === ".pdf" ? PDF_MIME : DOCX_MIME,
    sanitizedFileName,
    sizeBytes: file.size,
    buffer: file.buffer
  };
}

import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { z } from "zod";
import { getEnv } from "../config/env";
import { AppError } from "../utils/appError";

const execFileAsync = promisify(execFile);

export const resumeEducationEntrySchema = z.object({
  institution: z.string().trim().max(160).nullable().optional().default(null),
  degree: z.string().trim().max(80).nullable().optional().default(null),
  branch: z.string().trim().max(80).nullable().optional().default(null),
  graduationYear: z.number().int().min(2010).max(2035).nullable().optional().default(null),
  cgpa: z.number().min(0).max(10).nullable().optional().default(null)
});

export const resumeExperienceEntrySchema = z.object({
  role: z.string().trim().min(1).max(160),
  organization: z.string().trim().max(160).nullable().optional().default(null),
  duration: z.string().trim().max(100).nullable().optional().default(null),
  highlights: z.array(z.string().trim().max(300)).default([])
});

export const resumeProjectEntrySchema = z.object({
  title: z.string().trim().min(1).max(180),
  technologies: z.array(z.string().trim().max(60)).default([]),
  description: z.string().trim().max(1000).nullable().optional().default(null)
});

export const structuredResumeDataSchema = z.object({
  name: z.string().trim().max(120).nullable().optional().default(null),
  education: z.array(resumeEducationEntrySchema).default([]),
  graduationYear: z.number().int().min(2010).max(2035).nullable().optional().default(null),
  skills: z.array(z.string().trim().min(1).max(60)).default([]),
  experience: z.array(resumeExperienceEntrySchema).default([]),
  projects: z.array(resumeProjectEntrySchema).default([]),
  technologies: z.array(z.string().trim().min(1).max(60)).default([]),
  warnings: z.array(z.string().trim().max(400)).default([])
});

export const pythonParseResultSchema = z.object({
  status: z.enum([
    "COMPLETED",
    "NEEDS_REVIEW",
    "SCANNED_PDF",
    "MALFORMED",
    "UNSUPPORTED_FORMAT"
  ]),
  extractedText: z.string().default(""),
  structuredData: structuredResumeDataSchema.nullable().default(null),
  errorMessage: z.string().nullable().default(null)
});

export type PythonParseResult = z.infer<typeof pythonParseResultSchema>;

function resolveMonorepoRoot(): string {
  // When running from d:\LIKELY\server, parent contains ingestion/
  const cwd = process.cwd();
  return path.basename(cwd).toLowerCase() === "server"
    ? path.resolve(cwd, "..")
    : cwd;
}

export async function extractResumeWithPython(options: {
  buffer: Buffer;
  fileName: string;
  mimeType: string;
}): Promise<PythonParseResult> {
  const env = getEnv();
  const repoRoot = resolveMonorepoRoot();
  const ext = path.extname(options.fileName).toLowerCase() || ".bin";
  const tempPath = path.join(
    os.tmpdir(),
    `likely-resume-${crypto.randomUUID()}${ext}`
  );

  await fs.writeFile(tempPath, options.buffer);

  try {
    const { stdout } = await execFileAsync(
      env.PYTHON_EXECUTABLE,
      [
        "-m",
        "ingestion.resume_parser.cli",
        "--file",
        tempPath,
        "--name",
        options.fileName,
        "--mime",
        options.mimeType
      ],
      {
        cwd: repoRoot,
        timeout: 25_000,
        maxBuffer: 2 * 1024 * 1024
      }
    );

    const parsedJson = JSON.parse(stdout.trim()) as unknown;
    const validated = pythonParseResultSchema.safeParse(parsedJson);
    if (!validated.success) {
      throw new AppError("Resume extraction returned invalid structured data", {
        statusCode: 500,
        code: "INVALID_EXTRACTION_OUTPUT",
        details: validated.error.issues
      });
    }

    return validated.data;
  } catch (err) {
    if (err instanceof AppError) {
      throw err;
    }
    throw new AppError(
      `Failed to run Python resume parser: ${err instanceof Error ? err.message : String(err)}`,
      {
        statusCode: 500,
        code: "RESUME_EXTRACTOR_ERROR"
      }
    );
  } finally {
    await fs.unlink(tempPath).catch(() => undefined);
  }
}

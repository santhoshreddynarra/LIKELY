import crypto from "node:crypto";
import path from "node:path";
import type { ResumeSummary, StructuredResumeData } from "@likely/shared";
import type { Prisma, Resume, ResumeParseStatus } from "@prisma/client";
import { getEnv } from "../../config/env";
import { getPrismaClient } from "../../config/prisma";
import {
  getPrivateObjectStorage,
  getPrivateObjectStorageForProvider
} from "../../services/objectStorage";
import {
  extractResumeWithPython,
  type PythonParseResult
} from "../../services/resumeExtractor";
import {
  AppError,
  ForbiddenError,
  NotFoundError
} from "../../utils/appError";
import { validateResumeFile } from "../../utils/fileValidation";
import { recalculateMatchesForUser } from "../matching/matching.service";
import type { UpdateResumeBody, UploadResumeBody } from "./resumes.schema";

function serializeResume(row: Resume): ResumeSummary {
  return {
    id: row.id,
    userId: row.userId,
    title: row.title,
    fileName: row.fileName,
    mimeType: row.mimeType,
    fileSizeBytes: row.fileSizeBytes,
    parseStatus: row.parseStatus,
    parseError: row.parseError,
    extractedText: row.extractedText,
    parsedSkills: row.parsedSkills,
    parsedData: (row.parsedData as StructuredResumeData | null) ?? null,
    reviewedData: (row.reviewedData as StructuredResumeData | null) ?? null,
    isReviewed: row.isReviewed,
    isPrimary: row.isPrimary,
    parsedAt: row.parsedAt ? row.parsedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  };
}

async function assertResumeOwnership(
  userId: string,
  resumeId: string
): Promise<Resume> {
  const prisma = getPrismaClient();
  const resume = await prisma.resume.findUnique({
    where: { id: resumeId }
  });

  if (!resume) {
    throw new NotFoundError(`Resume '${resumeId}' was not found`);
  }

  if (resume.userId !== userId) {
    throw new ForbiddenError("You do not have access to this resume");
  }

  return resume;
}

export async function listResumesForUser(
  userId: string
): Promise<ResumeSummary[]> {
  const prisma = getPrismaClient();
  const rows = await prisma.resume.findMany({
    where: { userId },
    orderBy: [{ isPrimary: "desc" }, { createdAt: "desc" }]
  });
  return rows.map(serializeResume);
}

export async function getResumeForUser(
  userId: string,
  resumeId: string
): Promise<ResumeSummary> {
  const resume = await assertResumeOwnership(userId, resumeId);
  return serializeResume(resume);
}

export async function uploadAndParseResume(
  userId: string,
  file: Express.Multer.File | undefined,
  options: UploadResumeBody,
  extractor: (args: {
    buffer: Buffer;
    fileName: string;
    mimeType: string;
  }) => Promise<PythonParseResult> = extractResumeWithPython
): Promise<ResumeSummary> {
  const env = getEnv();
  const prisma = getPrismaClient();
  const storage = getPrivateObjectStorage();

  const maxBytes = env.RESUME_MAX_SIZE_MB * 1024 * 1024;
  const validatedFile = validateResumeFile(file, maxBytes);

  const parseResult = await extractor({
    buffer: validatedFile.buffer,
    fileName: validatedFile.sanitizedFileName,
    mimeType: validatedFile.canonicalMimeType
  });

  if (parseResult.status === "UNSUPPORTED_FORMAT") {
    throw new AppError(
      parseResult.errorMessage || "Unsupported resume file format",
      {
        statusCode: 415,
        code: "UNSUPPORTED_FILE_TYPE"
      }
    );
  }

  if (parseResult.status === "MALFORMED") {
    throw new AppError(
      parseResult.errorMessage || "Malformed or unreadable resume document",
      {
        statusCode: 422,
        code: "MALFORMED_RESUME_FILE"
      }
    );
  }

  const persistedParseStatus: ResumeParseStatus = parseResult.status;

  const storageKey = `resumes/${userId}/${crypto.randomUUID()}${validatedFile.extension}`;
  await storage.putObject(
    storageKey,
    validatedFile.buffer,
    validatedFile.canonicalMimeType
  );

  try {
    const existingCount = await prisma.resume.count({ where: { userId } });
    const shouldBePrimary =
      options.isPrimary === true || existingCount === 0;

    const defaultTitle =
      options.title ||
      path.basename(
        validatedFile.sanitizedFileName,
        validatedFile.extension
      ) ||
      "Resume";

    const parsedSkills = parseResult.structuredData?.skills ?? [];

    const created = await prisma.$transaction(async (tx) => {
      if (shouldBePrimary) {
        await tx.resume.updateMany({
          where: { userId, isPrimary: true },
          data: { isPrimary: false }
        });
      }

      const row = await tx.resume.create({
        data: {
          userId,
          title: defaultTitle,
          fileName: validatedFile.sanitizedFileName,
          fileUrl: `private://${storage.providerName}/${storageKey}`,
          storageKey,
          storageProvider: storage.providerName,
          mimeType: validatedFile.canonicalMimeType,
          fileSizeBytes: validatedFile.sizeBytes,
          parseStatus: persistedParseStatus,
          parseError: parseResult.errorMessage ?? null,
          extractedText: parseResult.extractedText || null,
          parsedSkills,
          parsedData: (parseResult.structuredData ??
            null) as Prisma.InputJsonValue,
          reviewedData: (parseResult.structuredData ??
            null) as Prisma.InputJsonValue,
          isReviewed: false,
          isPrimary: shouldBePrimary,
          parsedAt: new Date()
        }
      });

      return row;
    });

    await recalculateMatchesForUser(userId, { onlyExistingCache: true });

    return serializeResume(created);
  } catch (err) {
    await storage.deleteObject(storageKey).catch(() => undefined);
    throw err;
  }
}

export async function updateResumeForUser(
  userId: string,
  resumeId: string,
  input: UpdateResumeBody
): Promise<ResumeSummary> {
  const prisma = getPrismaClient();
  const existing = await assertResumeOwnership(userId, resumeId);

  const updated = await prisma.$transaction(async (tx) => {
    if (input.isPrimary === true) {
      await tx.resume.updateMany({
        where: { userId, isPrimary: true, id: { not: existing.id } },
        data: { isPrimary: false }
      });
    }

    const nextSkills =
      input.reviewedData?.skills !== undefined
        ? input.reviewedData.skills
        : existing.parsedSkills;

    const updatedResume = await tx.resume.update({
      where: { id: existing.id },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.isPrimary !== undefined ? { isPrimary: input.isPrimary } : {}),
        ...(input.reviewedData !== undefined
          ? {
              reviewedData: input.reviewedData as unknown as Prisma.InputJsonValue,
              parsedSkills: nextSkills,
              isReviewed: true,
              parseStatus:
                existing.parseStatus === "SCANNED_PDF" ||
                existing.parseStatus === "NEEDS_REVIEW"
                  ? "COMPLETED"
                  : existing.parseStatus
            }
          : {})
      }
    });

    if (input.syncToProfile && input.reviewedData) {
      const primaryEdu = input.reviewedData.education[0];
      await tx.studentProfile.upsert({
        where: { userId },
        create: {
          userId,
          collegeName: primaryEdu?.institution ?? null,
          degree: primaryEdu?.degree ?? null,
          branch: primaryEdu?.branch ?? null,
          graduationYear:
            input.reviewedData.graduationYear ??
            primaryEdu?.graduationYear ??
            null,
          cgpa: primaryEdu?.cgpa ?? null,
          skills: input.reviewedData.skills
        },
        update: {
          ...(primaryEdu?.institution
            ? { collegeName: primaryEdu.institution }
            : {}),
          ...(primaryEdu?.degree ? { degree: primaryEdu.degree } : {}),
          ...(primaryEdu?.branch ? { branch: primaryEdu.branch } : {}),
          ...(input.reviewedData.graduationYear || primaryEdu?.graduationYear
            ? {
                graduationYear:
                  input.reviewedData.graduationYear ??
                  primaryEdu?.graduationYear ??
                  null
              }
            : {}),
          ...(primaryEdu?.cgpa !== null && primaryEdu?.cgpa !== undefined
            ? { cgpa: primaryEdu.cgpa }
            : {}),
          skills: input.reviewedData.skills
        }
      });
    }

    return updatedResume;
  });

  await recalculateMatchesForUser(userId, { onlyExistingCache: true });

  return serializeResume(updated);
}

export async function downloadResumeForUser(
  userId: string,
  resumeId: string
): Promise<{
  buffer: Buffer;
  fileName: string;
  mimeType: string;
}> {
  const resume = await assertResumeOwnership(userId, resumeId);
  const storage = getPrivateObjectStorageForProvider(resume.storageProvider);
  const buffer = await storage.getObject(resume.storageKey);

  return {
    buffer,
    fileName: resume.fileName,
    mimeType: resume.mimeType
  };
}

export async function deleteResumeForUser(
  userId: string,
  resumeId: string
): Promise<{ id: string; deleted: true }> {
  const prisma = getPrismaClient();
  const resume = await assertResumeOwnership(userId, resumeId);
  const storage = getPrivateObjectStorageForProvider(resume.storageProvider);

  await prisma.$transaction(async (tx) => {
    await tx.resume.delete({ where: { id: resume.id } });

    if (resume.isPrimary) {
      const replacement = await tx.resume.findFirst({
        where: { userId },
        orderBy: { createdAt: "desc" }
      });
      if (replacement) {
        await tx.resume.update({
          where: { id: replacement.id },
          data: { isPrimary: true }
        });
      }
    }
  });

  await storage.deleteObject(resume.storageKey);
  await recalculateMatchesForUser(userId, { onlyExistingCache: true });

  return { id: resume.id, deleted: true };
}

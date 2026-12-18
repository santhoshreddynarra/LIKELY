import type { SavedJobSummary } from "@likely/shared";
import { getPrismaClient } from "../../config/prisma";
import { NotFoundError } from "../../utils/appError";
import { jobInclude, serializeJob } from "../jobs/jobs.service";

export async function listSavedJobsForUser(
  userId: string
): Promise<SavedJobSummary[]> {
  const prisma = getPrismaClient();

  const rows = await prisma.savedJob.findMany({
    where: { userId },
    include: {
      job: {
        include: jobInclude
      }
    },
    orderBy: { createdAt: "desc" }
  });

  const savedSet = new Set(rows.map((row) => row.jobId));

  return rows.map((row) => ({
    id: row.id,
    jobId: row.jobId,
    notes: row.notes,
    createdAt: row.createdAt.toISOString(),
    job: serializeJob(row.job, savedSet)
  }));
}

export async function saveJobForUser(
  userId: string,
  jobId: string,
  notes?: string | null
): Promise<{ id: string; jobId: string; saved: true }> {
  const prisma = getPrismaClient();

  const job = await prisma.job.findUnique({
    where: { id: jobId },
    select: { id: true }
  });

  if (!job) {
    throw new NotFoundError(`Opportunity '${jobId}' was not found`);
  }

  const saved = await prisma.savedJob.upsert({
    where: {
      userId_jobId: { userId, jobId }
    },
    update: {
      ...(notes !== undefined ? { notes } : {})
    },
    create: {
      userId,
      jobId,
      notes: notes ?? null
    }
  });

  return {
    id: saved.id,
    jobId: saved.jobId,
    saved: true
  };
}

export async function unsaveJobForUser(
  userId: string,
  jobId: string
): Promise<{ jobId: string; saved: false }> {
  const prisma = getPrismaClient();

  await prisma.savedJob.deleteMany({
    where: { userId, jobId }
  });

  return {
    jobId,
    saved: false
  };
}

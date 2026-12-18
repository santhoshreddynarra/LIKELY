import { z } from "zod";

const optionalBooleanFromQuery = z.preprocess((value) => {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    const lowered = value.trim().toLowerCase();
    if (lowered === "true" || lowered === "1") return true;
    if (lowered === "false" || lowered === "0") return false;
  }
  return undefined;
}, z.boolean().optional());

export const listJobsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
  search: z.string().trim().max(120).optional(),
  opportunityType: z.enum(["INTERNSHIP", "FRESHER_JOB"]).optional(),
  workMode: z.enum(["ONSITE", "HYBRID", "REMOTE"]).optional(),
  status: z
    .enum(["ACTIVE", "POSSIBLY_CLOSED", "EXPIRED", "ARCHIVED", "DRAFT"])
    .default("ACTIVE"),
  sourceSlug: z.string().trim().max(100).optional(),
  location: z.string().trim().max(80).optional(),
  gradYear: z.coerce.number().int().min(2020).max(2035).optional(),
  degree: z.string().trim().max(60).optional(),
  branch: z.string().trim().max(40).optional(),
  skills: z.string().trim().max(300).optional(),
  minStipendInr: z.coerce.number().int().min(0).max(500000).optional(),
  minCtcLpa: z.coerce.number().min(0).max(200).optional(),
  hasCompensation: optionalBooleanFromQuery,
  postedWithinDays: z.coerce.number().int().min(1).max(365).optional(),
  savedOnly: optionalBooleanFromQuery,
  sort: z.enum(["recent", "relevance"]).default("recent")
});

export const jobIdentifierParamsSchema = z.object({
  identifier: z.string().trim().min(1).max(160)
});

export type ListJobsQuery = z.infer<typeof listJobsQuerySchema>;
export type JobIdentifierParams = z.infer<typeof jobIdentifierParamsSchema>;

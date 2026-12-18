import { z } from "zod";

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
  branch: z.string().trim().max(40).optional()
});

export const jobIdentifierParamsSchema = z.object({
  identifier: z.string().trim().min(1).max(160)
});

export type ListJobsQuery = z.infer<typeof listJobsQuerySchema>;
export type JobIdentifierParams = z.infer<typeof jobIdentifierParamsSchema>;

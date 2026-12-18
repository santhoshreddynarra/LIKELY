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

export const recommendedMatchesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(6),
  eligibility: z
    .enum(["ELIGIBLE", "POSSIBLY_ELIGIBLE", "INELIGIBLE", "UNKNOWN"])
    .optional(),
  includeIneligible: optionalBooleanFromQuery,
  opportunityType: z.enum(["INTERNSHIP", "FRESHER_JOB"]).optional(),
  workMode: z.enum(["ONSITE", "HYBRID", "REMOTE"]).optional()
});

export const matchJobIdentifierParamsSchema = z.object({
  identifier: z.string().trim().min(1).max(160)
});

export const recalculateMatchesBodySchema = z.object({
  jobIds: z.array(z.string().trim().min(1).max(100)).max(100).optional()
});

export type RecommendedMatchesQuery = z.infer<
  typeof recommendedMatchesQuerySchema
>;
export type MatchJobIdentifierParams = z.infer<
  typeof matchJobIdentifierParamsSchema
>;
export type RecalculateMatchesBody = z.infer<
  typeof recalculateMatchesBodySchema
>;

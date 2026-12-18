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

export const adminIdParamsSchema = z.object({
  id: z.string().trim().min(1).max(100)
});

export const listAdminFetchRunsQuerySchema = z.object({
  status: z.enum(["PENDING", "RUNNING", "COMPLETED", "FAILED"]).optional(),
  sourceId: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25)
});

export const listAdminJobsQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  status: z
    .enum(["ACTIVE", "POSSIBLY_CLOSED", "EXPIRED", "ARCHIVED", "DRAFT"])
    .optional(),
  sourceId: z.string().trim().max(100).optional(),
  needsReview: optionalBooleanFromQuery,
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20)
});

export const updateAdminSourceBodySchema = z
  .object({
    isActive: z.boolean().optional(),
    rateLimitMs: z.coerce.number().int().min(100).max(60000).optional(),
    reason: z.string().trim().max(300).optional()
  })
  .refine(
    (v) => v.isActive !== undefined || v.rateLimitMs !== undefined,
    "Provide at least isActive or rateLimitMs to update source."
  );

export const reviewAdminJobBodySchema = z.object({
  needsReview: z.boolean(),
  reviewReason: z.string().trim().max(500).nullable().optional(),
  nextStatus: z.enum(["ACTIVE", "POSSIBLY_CLOSED", "ARCHIVED"]).optional()
});

export const listAdminAuditLogsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(30),
  action: z.string().trim().max(80).optional(),
  targetType: z.string().trim().max(60).optional()
});

export type AdminIdParams = z.infer<typeof adminIdParamsSchema>;
export type ListAdminFetchRunsQuery = z.infer<
  typeof listAdminFetchRunsQuerySchema
>;
export type ListAdminJobsQuery = z.infer<typeof listAdminJobsQuerySchema>;
export type UpdateAdminSourceBody = z.infer<typeof updateAdminSourceBodySchema>;
export type ReviewAdminJobBody = z.infer<typeof reviewAdminJobBodySchema>;
export type ListAdminAuditLogsQuery = z.infer<
  typeof listAdminAuditLogsQuerySchema
>;

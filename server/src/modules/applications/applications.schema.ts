import { z } from "zod";

export const applicationStatusEnum = z.enum([
  "INTERESTED",
  "SAVED",
  "APPLIED",
  "ONLINE_ASSESSMENT",
  "INTERVIEW",
  "SELECTED",
  "REJECTED",
  "WITHDRAWN"
]);

export const listApplicationsQuerySchema = z.object({
  status: applicationStatusEnum.optional()
});

export const applicationIdParamsSchema = z.object({
  id: z.string().trim().min(1).max(100)
});

export const prepareApplicationBodySchema = z.object({
  jobId: z.string().trim().min(1).max(100),
  resumeId: z.string().trim().min(1).max(100).optional(),
  initialStatus: z.enum(["INTERESTED", "SAVED"]).default("INTERESTED"),
  allowExternalFetch: z.boolean().default(false)
});

export const updateApplicationBodySchema = z.object({
  status: applicationStatusEnum.optional(),
  resumeId: z.string().trim().min(1).max(100).nullable().optional(),
  notes: z.string().trim().max(4000).nullable().optional(),
  recordPortalOpen: z.boolean().optional(),
  confirmManualSubmission: z.boolean().optional(),
  statusNote: z.string().trim().max(500).optional()
});

export const updateApplicationAnswersBodySchema = z.object({
  answers: z
    .array(
      z.object({
        questionId: z.string().trim().min(1).max(120),
        answer: z.string().max(4000).optional(),
        approved: z.boolean().optional()
      })
    )
    .max(50)
    .default([]),
  approveAll: z.boolean().optional()
});

export const addCustomQuestionBodySchema = z.object({
  prompt: z.string().trim().min(3, "Question prompt is required").max(400),
  type: z
    .enum(["TEXT", "TEXTAREA", "SELECT", "BOOLEAN", "URL", "EMAIL", "NUMBER"])
    .default("TEXTAREA"),
  required: z.boolean().default(false)
});

export type ListApplicationsQuery = z.infer<typeof listApplicationsQuerySchema>;
export type ApplicationIdParams = z.infer<typeof applicationIdParamsSchema>;
export type PrepareApplicationBody = z.infer<
  typeof prepareApplicationBodySchema
>;
export type UpdateApplicationBody = z.infer<typeof updateApplicationBodySchema>;
export type UpdateApplicationAnswersBody = z.infer<
  typeof updateApplicationAnswersBodySchema
>;
export type AddCustomQuestionBody = z.infer<typeof addCustomQuestionBodySchema>;

import { z } from "zod";
import { structuredResumeDataSchema } from "../../services/resumeExtractor";

export const uploadResumeBodySchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Resume title cannot be empty")
    .max(120, "Resume title must be at most 120 characters")
    .optional(),
  isPrimary: z
    .union([z.boolean(), z.enum(["true", "false"])])
    .optional()
    .transform((val) => (val === undefined ? undefined : val === true || val === "true"))
});

export const resumeIdParamsSchema = z.object({
  id: z.string().trim().min(1).max(100)
});

export const updateResumeBodySchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Resume title cannot be empty")
    .max(120)
    .optional(),
  isPrimary: z.boolean().optional(),
  reviewedData: structuredResumeDataSchema.optional(),
  syncToProfile: z.boolean().optional()
});

export type UploadResumeBody = z.infer<typeof uploadResumeBodySchema>;
export type ResumeIdParams = z.infer<typeof resumeIdParamsSchema>;
export type UpdateResumeBody = z.infer<typeof updateResumeBodySchema>;

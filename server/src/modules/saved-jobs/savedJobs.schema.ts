import { z } from "zod";

export const savedJobParamsSchema = z.object({
  jobId: z.string().trim().min(1).max(100)
});

export const saveJobBodySchema = z.object({
  notes: z.string().trim().max(2000).nullable().optional()
});

export type SavedJobParams = z.infer<typeof savedJobParamsSchema>;
export type SaveJobBody = z.infer<typeof saveJobBodySchema>;

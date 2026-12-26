import { z } from "zod";

export const APPROVED_EXTERNAL_ADAPTERS = [
  "greenhouse",
  "lever",
  "ashby",
  "workday",
  "linkedin",
  "generic_careers",
  "company_careers",
  "rapidapi_career_site"
] as const;

export const sourceDefinitionSchema = z.object({
  name: z.string().trim().min(1).max(160),
  slug: z.string().trim().min(1).max(100),
  sourceType: z.enum(["COMPANY_CAREERS", "JOB_BOARD", "ATS_FEED", "MANUAL"]),
  adapterType: z.enum(APPROVED_EXTERNAL_ADAPTERS),
  baseUrl: z.string().trim().url().max(400),
  isActive: z.boolean().default(true),
  rateLimitMs: z.coerce.number().int().min(0).max(60000).default(1000),
  respectRobotsTxt: z.boolean().default(true),
  config: z.record(z.unknown()).optional()
});

export const syncSourcesBodySchema = z.object({
  sources: z.array(sourceDefinitionSchema).min(1).max(100)
});

export const normalizedJobInputSchema = z.object({
  externalId: z.string().trim().min(1).max(160),
  externalJobId: z.string().trim().min(1).max(160).nullable().optional(),
  slug: z.string().trim().min(1).max(140),
  title: z.string().trim().min(1).max(200),
  companyName: z.string().trim().min(1).max(160),
  companySlug: z.string().trim().min(1).max(120),
  companyWebsiteUrl: z.string().trim().url().max(300).nullable().optional(),
  canonicalUrl: z.string().trim().url().max(500),
  applyUrl: z.string().trim().url().max(500),
  applicationUrl: z.string().trim().url().max(500).nullable().optional(),
  originalApplicationUrl: z.string().trim().url().max(500).nullable().optional(),
  sourceUrl: z.string().trim().url().max(500).nullable().optional(),
  sourcePlatform: z.string().trim().max(80).nullable().optional(),
  sourceType: z.string().trim().max(60).nullable().optional(),
  sourceName: z.string().trim().max(160).nullable().optional(),
  opportunityType: z.enum(["INTERNSHIP", "FRESHER_JOB"]),
  workMode: z.enum(["ONSITE", "HYBRID", "REMOTE"]),
  location: z.string().trim().min(1).max(200),
  isIndiaRemote: z.boolean().default(false),
  stipendMin: z.number().int().min(0).nullable().optional(),
  stipendMax: z.number().int().min(0).nullable().optional(),
  ctcMinLpa: z.number().min(0).nullable().optional(),
  ctcMaxLpa: z.number().min(0).nullable().optional(),
  durationMonths: z.number().int().min(1).max(36).nullable().optional(),
  minCgpa: z.number().min(0).max(10).nullable().optional(),
  maxActiveBacklogs: z.number().int().min(0).max(20).nullable().optional(),
  eligibleBranches: z.array(z.string().trim().min(1).max(40)).default([]),
  eligibleDegrees: z.array(z.string().trim().min(1).max(60)).default([]),
  eligibleGradYears: z.array(z.number().int().min(2020).max(2035)).default([]),
  skills: z.array(z.string().trim().min(1).max(60)).default([]),
  description: z.string().trim().min(1).max(60000),
  eligibilityNotes: z.string().trim().max(4000).nullable().optional(),
  postedAt: z.string().datetime({ offset: true }).nullable().optional(),
  deadlineAt: z.string().datetime({ offset: true }).nullable().optional(),
  lastVerifiedAt: z.string().datetime({ offset: true }).nullable().optional(),
  verificationStatus: z
    .enum(["LIVE_VERIFIED", "INDEXED", "UNVERIFIED", "CLOSED"])
    .optional(),
  contentHash: z.string().trim().max(128).optional()
});

export const ingestBatchBodySchema = z.object({
  sourceSlug: z.string().trim().min(1).max(100),
  status: z.enum(["COMPLETED", "FAILED"]),
  isFullSnapshot: z.boolean().default(true),
  durationMs: z.number().int().min(0).optional(),
  errorMessage: z.string().trim().max(4000).nullable().optional(),
  metadata: z.record(z.unknown()).optional(),
  items: z.array(normalizedJobInputSchema).max(500).default([])
});

export const listRunsQuerySchema = z.object({
  sourceSlug: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20)
});

export const workerHeartbeatBodySchema = z.object({
  workerId: z.string().trim().min(1).max(120),
  status: z.enum(["idle", "running", "error"]),
  sourcesChecked: z.coerce.number().int().min(0).optional(),
  lastRunStatus: z.string().trim().max(60).optional(),
  message: z.string().trim().max(500).optional(),
  timestamp: z.string().datetime().optional()
});

export type SyncSourcesBody = z.infer<typeof syncSourcesBodySchema>;
export type NormalizedJobInput = z.infer<typeof normalizedJobInputSchema>;
export type IngestBatchBody = z.infer<typeof ingestBatchBodySchema>;
export type ListRunsQuery = z.infer<typeof listRunsQuerySchema>;
export type WorkerHeartbeatBody = z.infer<typeof workerHeartbeatBodySchema>;

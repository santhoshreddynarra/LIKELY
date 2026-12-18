import { z } from "zod";

const emptyToNullString = (maxLength: number) =>
  z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? null : value),
    z.string().trim().max(maxLength).nullable().optional()
  );

const optionalUrlSchema = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? null : value),
  z
    .string()
    .trim()
    .url("Please enter a valid URL starting with http:// or https://")
    .max(300)
    .nullable()
    .optional()
);

function deduplicateStrings(items: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const item of items) {
    const trimmed = item.trim();
    const lowered = trimmed.toLowerCase();
    if (trimmed && !seen.has(lowered)) {
      seen.add(lowered);
      result.push(trimmed);
    }
  }

  return result;
}

const stringListSchema = (maxItems: number, maxItemLen = 60) =>
  z
    .array(z.string().trim().min(1).max(maxItemLen))
    .max(maxItems)
    .transform(deduplicateStrings)
    .optional();

export const updateProfileBodySchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters")
    .max(100, "Full name must be at most 100 characters")
    .optional(),
  collegeName: emptyToNullString(160),
  degree: emptyToNullString(80),
  branch: emptyToNullString(80),
  graduationYear: z.preprocess(
    (value) => (value === "" ? null : value),
    z.coerce
      .number()
      .int()
      .min(2020, "Graduation year must be 2020 or later")
      .max(2035, "Graduation year must be 2035 or earlier")
      .nullable()
      .optional()
  ),
  cgpa: z.preprocess(
    (value) => (value === "" ? null : value),
    z.coerce
      .number()
      .min(0, "CGPA cannot be negative")
      .max(10, "CGPA must be on a 10-point scale")
      .nullable()
      .optional()
  ),
  activeBacklogs: z.coerce.number().int().min(0).max(20).optional(),
  city: emptyToNullString(80),
  state: emptyToNullString(80),
  phone: emptyToNullString(20),
  skills: stringListSchema(40, 50),
  linkedinUrl: optionalUrlSchema,
  githubUrl: optionalUrlSchema,
  portfolioUrl: optionalUrlSchema,
  preferredRoles: stringListSchema(15, 80),
  preferredTypes: z
    .array(z.enum(["INTERNSHIP", "FRESHER_JOB"]))
    .max(2)
    .optional(),
  preferredWorkModes: z
    .array(z.enum(["ONSITE", "HYBRID", "REMOTE"]))
    .max(3)
    .optional(),
  preferredLocations: stringListSchema(15, 80),
  minStipendInr: z.preprocess(
    (value) => (value === "" ? null : value),
    z.coerce.number().int().min(0).max(500000).nullable().optional()
  ),
  minCtcLpa: z.preprocess(
    (value) => (value === "" ? null : value),
    z.coerce.number().min(0).max(200).nullable().optional()
  ),
  emailAlertsEnabled: z.boolean().optional(),
  realtimeAlertsEnabled: z.boolean().optional(),
  digestFrequency: z.enum(["INSTANT", "DAILY", "WEEKLY"]).optional(),
  minMatchScore: z.coerce.number().int().min(0).max(100).optional(),
  alertGradYears: z
    .array(z.coerce.number().int().min(2020).max(2035))
    .max(10)
    .optional(),
  includePossiblyEligibleAlerts: z.boolean().optional(),
  telegramAlertsEnabled: z.boolean().optional(),
  telegramChatId: emptyToNullString(64),
  maxAlertsPerDay: z.coerce.number().int().min(1).max(50).optional(),
  onboardingStep: z.coerce.number().int().min(1).max(4).optional(),
  onboardingCompleted: z.boolean().optional()
});

export type UpdateProfileBody = z.infer<typeof updateProfileBodySchema>;

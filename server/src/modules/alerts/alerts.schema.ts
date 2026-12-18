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

const emptyToNullString = (maxLen: number) =>
  z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? null : value),
    z.string().trim().max(maxLen).nullable().optional()
  );

export const listNotificationsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  unreadOnly: optionalBooleanFromQuery
});

export const notificationIdParamsSchema = z.object({
  id: z.string().trim().min(1).max(100)
});

export const savedSearchIdParamsSchema = z.object({
  id: z.string().trim().min(1).max(100)
});

export const savedSearchFiltersSchema = z.object({
  search: z.string().trim().max(120).optional(),
  opportunityType: z.enum(["INTERNSHIP", "FRESHER_JOB"]).optional(),
  workMode: z.enum(["ONSITE", "HYBRID", "REMOTE"]).optional(),
  gradYear: z.coerce.number().int().min(2020).max(2035).optional(),
  degree: z.string().trim().max(60).optional(),
  branch: z.string().trim().max(40).optional(),
  location: z.string().trim().max(80).optional(),
  skills: z.string().trim().max(300).optional(),
  minStipendInr: z.coerce.number().int().min(0).max(500000).optional(),
  minCtcLpa: z.coerce.number().min(0).max(200).optional(),
  hasCompensation: z.boolean().optional()
});

export const createSavedSearchBodySchema = z.object({
  name: z.string().trim().min(1, "Saved search name is required").max(120),
  queryFilters: savedSearchFiltersSchema,
  alertsEnabled: z.boolean().default(true),
  minMatchScore: z.coerce.number().int().min(0).max(100).nullable().optional(),
  gradYears: z
    .array(z.coerce.number().int().min(2020).max(2035))
    .max(10)
    .default([])
});

export const updateSavedSearchBodySchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  queryFilters: savedSearchFiltersSchema.optional(),
  alertsEnabled: z.boolean().optional(),
  minMatchScore: z.coerce.number().int().min(0).max(100).nullable().optional(),
  gradYears: z
    .array(z.coerce.number().int().min(2020).max(2035))
    .max(10)
    .optional()
});

export const updateAlertPreferencesBodySchema = z
  .object({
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
    maxAlertsPerDay: z.coerce.number().int().min(1).max(50).optional()
  })
  .superRefine((val, ctx) => {
    if (
      val.telegramChatId &&
      !/^(?:-?\d{5,20}|@[a-zA-Z0-9_]{4,40})$/.test(val.telegramChatId)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["telegramChatId"],
        message:
          "Telegram Chat ID must be a numeric ID (e.g. 123456789) or @username."
      });
    }
  });

export type ListNotificationsQuery = z.infer<
  typeof listNotificationsQuerySchema
>;
export type NotificationIdParams = z.infer<typeof notificationIdParamsSchema>;
export type SavedSearchIdParams = z.infer<typeof savedSearchIdParamsSchema>;
export type CreateSavedSearchBody = z.infer<typeof createSavedSearchBodySchema>;
export type UpdateSavedSearchBody = z.infer<typeof updateSavedSearchBodySchema>;
export type UpdateAlertPreferencesBody = z.infer<
  typeof updateAlertPreferencesBodySchema
>;

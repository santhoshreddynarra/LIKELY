import { z } from "zod";

export const registerBodySchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters")
    .max(100, "Full name must be at most 100 characters"),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Please enter a valid email address")
    .max(180, "Email address is too long"),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password must be at most 128 characters")
    .regex(
      /^(?=.*[A-Za-z])(?=.*\d).+$/,
      "Password must contain at least one letter and one number"
    ),
  privacyConsentAccepted: z
    .boolean()
    .refine(
      (value) => value === true,
      "You must accept the Privacy Policy and Terms of Service"
    )
    .default(true),
  aiProcessingConsent: z.boolean().default(true)
});

export const loginBodySchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Please enter a valid email address"),
  password: z.string().min(1, "Password is required").max(128)
});

export const updatePrivacyConsentBodySchema = z.object({
  acceptLatestPolicy: z.boolean().optional(),
  aiProcessingConsent: z.boolean().optional(),
  emailAlertsEnabled: z.boolean().optional(),
  realtimeAlertsEnabled: z.boolean().optional(),
  telegramAlertsEnabled: z.boolean().optional()
});

export const deleteAccountBodySchema = z.object({
  confirmationText: z.literal("DELETE", {
    errorMap: () => ({
      message: 'Type "DELETE" to permanently remove your account'
    })
  }),
  password: z.string().min(1).max(128).optional()
});

export type RegisterBody = z.infer<typeof registerBodySchema>;
export type LoginBody = z.infer<typeof loginBodySchema>;
export type UpdatePrivacyConsentBody = z.infer<
  typeof updatePrivacyConsentBodySchema
>;
export type DeleteAccountBody = z.infer<typeof deleteAccountBodySchema>;

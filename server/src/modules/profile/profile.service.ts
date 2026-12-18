import type { StudentAccountPayload } from "@likely/shared";
import type { Prisma } from "@prisma/client";
import { getPrismaClient } from "../../config/prisma";
import { NotFoundError } from "../../utils/appError";
import { getStudentAccountById, serializeStudentAccount } from "../auth/auth.service";
import { recalculateMatchesForUser } from "../matching/matching.service";
import type { UpdateProfileBody } from "./profile.schema";

const accountUserSelect = {
  id: true,
  email: true,
  fullName: true,
  role: true,
  isEmailVerified: true,
  onboardingCompleted: true,
  onboardingStep: true,
  onboardingCompletedAt: true,
  createdAt: true,
  updatedAt: true,
  profile: true,
  preference: true
} satisfies Prisma.UserSelect;

export async function getStudentProfileByUserId(
  userId: string
): Promise<StudentAccountPayload> {
  return getStudentAccountById(userId);
}

export async function updateStudentProfileByUserId(
  userId: string,
  input: UpdateProfileBody
): Promise<StudentAccountPayload> {
  const prisma = getPrismaClient();

  const existing = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, onboardingCompletedAt: true }
  });

  if (!existing) {
    throw new NotFoundError("Student account was not found");
  }

  const profileData: Prisma.StudentProfileUpdateInput = {
    ...(input.collegeName !== undefined ? { collegeName: input.collegeName } : {}),
    ...(input.degree !== undefined ? { degree: input.degree } : {}),
    ...(input.branch !== undefined ? { branch: input.branch } : {}),
    ...(input.graduationYear !== undefined
      ? { graduationYear: input.graduationYear }
      : {}),
    ...(input.cgpa !== undefined ? { cgpa: input.cgpa } : {}),
    ...(input.activeBacklogs !== undefined
      ? { activeBacklogs: input.activeBacklogs }
      : {}),
    ...(input.city !== undefined ? { city: input.city } : {}),
    ...(input.state !== undefined ? { state: input.state } : {}),
    ...(input.phone !== undefined ? { phone: input.phone } : {}),
    ...(input.skills !== undefined ? { skills: input.skills } : {}),
    ...(input.linkedinUrl !== undefined ? { linkedinUrl: input.linkedinUrl } : {}),
    ...(input.githubUrl !== undefined ? { githubUrl: input.githubUrl } : {}),
    ...(input.portfolioUrl !== undefined
      ? { portfolioUrl: input.portfolioUrl }
      : {})
  };

  const preferenceData: Prisma.UserPreferenceUpdateInput = {
    ...(input.preferredRoles !== undefined
      ? { preferredRoles: input.preferredRoles }
      : {}),
    ...(input.preferredTypes !== undefined
      ? { preferredTypes: input.preferredTypes }
      : {}),
    ...(input.preferredWorkModes !== undefined
      ? { preferredWorkModes: input.preferredWorkModes }
      : {}),
    ...(input.preferredLocations !== undefined
      ? { preferredLocations: input.preferredLocations }
      : {}),
    ...(input.minStipendInr !== undefined
      ? { minStipendInr: input.minStipendInr }
      : {}),
    ...(input.minCtcLpa !== undefined ? { minCtcLpa: input.minCtcLpa } : {}),
    ...(input.emailAlertsEnabled !== undefined
      ? { emailAlertsEnabled: input.emailAlertsEnabled }
      : {}),
    ...(input.realtimeAlertsEnabled !== undefined
      ? { realtimeAlertsEnabled: input.realtimeAlertsEnabled }
      : {}),
    ...(input.digestFrequency !== undefined
      ? { digestFrequency: input.digestFrequency }
      : {}),
    ...(input.minMatchScore !== undefined
      ? { minMatchScore: input.minMatchScore }
      : {}),
    ...(input.alertGradYears !== undefined
      ? { alertGradYears: input.alertGradYears }
      : {}),
    ...(input.includePossiblyEligibleAlerts !== undefined
      ? { includePossiblyEligibleAlerts: input.includePossiblyEligibleAlerts }
      : {}),
    ...(input.telegramAlertsEnabled !== undefined
      ? {
          telegramAlertsEnabled: input.telegramAlertsEnabled,
          telegramOptedInAt: input.telegramAlertsEnabled ? new Date() : null
        }
      : {}),
    ...(input.telegramChatId !== undefined
      ? { telegramChatId: input.telegramChatId }
      : {}),
    ...(input.maxAlertsPerDay !== undefined
      ? { maxAlertsPerDay: input.maxAlertsPerDay }
      : {})
  };

  const hasProfileUpdates = Object.keys(profileData).length > 0;
  const hasPreferenceUpdates = Object.keys(preferenceData).length > 0;

  const updated = await prisma.$transaction(async (tx) => {
    if (hasProfileUpdates) {
      await tx.studentProfile.upsert({
        where: { userId },
        create: {
          userId,
          collegeName: input.collegeName ?? null,
          degree: input.degree ?? null,
          branch: input.branch ?? null,
          graduationYear: input.graduationYear ?? null,
          cgpa: input.cgpa ?? null,
          activeBacklogs: input.activeBacklogs ?? 0,
          city: input.city ?? null,
          state: input.state ?? null,
          phone: input.phone ?? null,
          skills: input.skills ?? [],
          linkedinUrl: input.linkedinUrl ?? null,
          githubUrl: input.githubUrl ?? null,
          portfolioUrl: input.portfolioUrl ?? null
        },
        update: profileData
      });
    }

    if (hasPreferenceUpdates) {
      await tx.userPreference.upsert({
        where: { userId },
        create: {
          userId,
          preferredRoles: input.preferredRoles ?? [],
          preferredTypes: input.preferredTypes ?? [],
          preferredWorkModes: input.preferredWorkModes ?? [],
          preferredLocations: input.preferredLocations ?? [],
          minStipendInr: input.minStipendInr ?? null,
          minCtcLpa: input.minCtcLpa ?? null,
          emailAlertsEnabled: input.emailAlertsEnabled ?? true,
          realtimeAlertsEnabled: input.realtimeAlertsEnabled ?? true,
          digestFrequency: input.digestFrequency ?? "DAILY",
          minMatchScore: input.minMatchScore ?? 65,
          alertGradYears: input.alertGradYears ?? [],
          includePossiblyEligibleAlerts:
            input.includePossiblyEligibleAlerts ?? true,
          telegramAlertsEnabled: input.telegramAlertsEnabled ?? false,
          telegramChatId: input.telegramChatId ?? null,
          telegramOptedInAt: input.telegramAlertsEnabled ? new Date() : null,
          maxAlertsPerDay: input.maxAlertsPerDay ?? 10
        },
        update: preferenceData
      });
    }

    const shouldSetCompletedAt =
      input.onboardingCompleted === true && !existing.onboardingCompletedAt;

    return tx.user.update({
      where: { id: userId },
      data: {
        ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
        ...(input.onboardingStep !== undefined
          ? { onboardingStep: input.onboardingStep }
          : {}),
        ...(input.onboardingCompleted !== undefined
          ? { onboardingCompleted: input.onboardingCompleted }
          : {}),
        ...(shouldSetCompletedAt
          ? { onboardingCompletedAt: new Date() }
          : {})
      },
      select: accountUserSelect
    });
  });

  await recalculateMatchesForUser(userId, { onlyExistingCache: true });

  return serializeStudentAccount(updated);
}

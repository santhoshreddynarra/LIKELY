import type {
  AccountDataExport,
  AuthUser,
  PrivacyConsentSummary,
  StudentAccountPayload,
  StudentProfileSummary,
  StructuredResumeData,
  UserPreferenceSummary
} from "@likely/shared";
import type { Prisma } from "@prisma/client";
import { getLogger } from "../../config/logger";
import { getPrismaClient } from "../../config/prisma";
import { signSessionToken } from "../../services/authToken";
import { getPrivateObjectStorageForProvider } from "../../services/objectStorage";
import { hashPassword, verifyPassword } from "../../services/password";
import {
  AppError,
  ConflictError,
  NotFoundError,
  UnauthorizedError
} from "../../utils/appError";
import type {
  DeleteAccountBody,
  LoginBody,
  RegisterBody,
  UpdatePrivacyConsentBody
} from "./auth.schema";

export const CURRENT_PRIVACY_POLICY_VERSION = "2026-12-18";

export const accountUserSelect = {
  id: true,
  email: true,
  fullName: true,
  role: true,
  isEmailVerified: true,
  onboardingCompleted: true,
  onboardingStep: true,
  onboardingCompletedAt: true,
  privacyPolicyVersion: true,
  privacyConsentAt: true,
  termsAcceptedAt: true,
  aiProcessingConsent: true,
  createdAt: true,
  updatedAt: true,
  profile: true,
  preference: true
} satisfies Prisma.UserSelect;

type AccountUserRow = Prisma.UserGetPayload<{
  select: typeof accountUserSelect;
}>;

// Precomputed bcrypt hash used when an email is unknown so login timing remains consistent
const DUMMY_BCRYPT_HASH =
  "$2b$10$CwTycUXWue0Thq9StjUM0uJ8uX2Z2V.N4q1Q6D8X7H7jR0d5p7M7q";

export function serializeStudentAccount(
  row: AccountUserRow
): StudentAccountPayload {
  const user: AuthUser = {
    id: row.id,
    email: row.email,
    fullName: row.fullName,
    role: row.role,
    isEmailVerified: row.isEmailVerified,
    onboardingCompleted: row.onboardingCompleted,
    onboardingStep: row.onboardingStep,
    onboardingCompletedAt: row.onboardingCompletedAt
      ? row.onboardingCompletedAt.toISOString()
      : null,
    privacyPolicyVersion: row.privacyPolicyVersion ?? null,
    privacyConsentAt: row.privacyConsentAt
      ? row.privacyConsentAt.toISOString()
      : null,
    termsAcceptedAt: row.termsAcceptedAt
      ? row.termsAcceptedAt.toISOString()
      : null,
    aiProcessingConsent: row.aiProcessingConsent,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  };

  const profile: StudentProfileSummary | null = row.profile
    ? {
        id: row.profile.id,
        userId: row.profile.userId,
        collegeName: row.profile.collegeName,
        degree: row.profile.degree,
        branch: row.profile.branch,
        graduationYear: row.profile.graduationYear,
        cgpa: row.profile.cgpa,
        activeBacklogs: row.profile.activeBacklogs,
        city: row.profile.city,
        state: row.profile.state,
        phone: row.profile.phone,
        skills: row.profile.skills,
        linkedinUrl: row.profile.linkedinUrl,
        githubUrl: row.profile.githubUrl,
        portfolioUrl: row.profile.portfolioUrl,
        createdAt: row.profile.createdAt.toISOString(),
        updatedAt: row.profile.updatedAt.toISOString()
      }
    : null;

  const preference: UserPreferenceSummary | null = row.preference
    ? {
        id: row.preference.id,
        userId: row.preference.userId,
        preferredRoles: row.preference.preferredRoles,
        preferredTypes: row.preference.preferredTypes,
        preferredWorkModes: row.preference.preferredWorkModes,
        preferredLocations: row.preference.preferredLocations,
        minStipendInr: row.preference.minStipendInr,
        minCtcLpa: row.preference.minCtcLpa,
        emailAlertsEnabled: row.preference.emailAlertsEnabled,
        realtimeAlertsEnabled: row.preference.realtimeAlertsEnabled,
        digestFrequency: row.preference.digestFrequency,
        minMatchScore: row.preference.minMatchScore,
        alertGradYears: row.preference.alertGradYears,
        includePossiblyEligibleAlerts:
          row.preference.includePossiblyEligibleAlerts,
        telegramAlertsEnabled: row.preference.telegramAlertsEnabled,
        telegramChatId: row.preference.telegramChatId,
        telegramOptedInAt: row.preference.telegramOptedInAt
          ? row.preference.telegramOptedInAt.toISOString()
          : null,
        maxAlertsPerDay: row.preference.maxAlertsPerDay,
        createdAt: row.preference.createdAt.toISOString(),
        updatedAt: row.preference.updatedAt.toISOString()
      }
    : null;

  return { user, profile, preference };
}

export async function registerStudent(input: RegisterBody): Promise<{
  account: StudentAccountPayload;
  token: string;
}> {
  const prisma = getPrismaClient();
  const normalizedEmail = input.email.trim().toLowerCase();

  const existing = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: { id: true }
  });

  if (existing) {
    throw new ConflictError(
      "An account with this email already exists",
      "EMAIL_ALREADY_EXISTS"
    );
  }

  const passwordHash = await hashPassword(input.password);

  const now = new Date();
  const createdUser = await prisma.$transaction(async (tx) => {
    return tx.user.create({
      data: {
        email: normalizedEmail,
        fullName: input.fullName.trim(),
        passwordHash,
        role: "STUDENT",
        onboardingCompleted: false,
        onboardingStep: 1,
        privacyPolicyVersion: CURRENT_PRIVACY_POLICY_VERSION,
        privacyConsentAt: now,
        termsAcceptedAt: now,
        aiProcessingConsent: input.aiProcessingConsent ?? true,
        profile: {
          create: {}
        },
        preference: {
          create: {}
        }
      },
      select: accountUserSelect
    });
  });

  const token = signSessionToken({
    sub: createdUser.id,
    role: createdUser.role
  });

  return {
    account: serializeStudentAccount(createdUser),
    token
  };
}

export async function loginStudent(input: LoginBody): Promise<{
  account: StudentAccountPayload;
  token: string;
}> {
  const prisma = getPrismaClient();
  const normalizedEmail = input.email.trim().toLowerCase();

  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: {
      ...accountUserSelect,
      passwordHash: true
    }
  });

  if (!user || !user.passwordHash) {
    await verifyPassword(input.password, DUMMY_BCRYPT_HASH);
    throw new UnauthorizedError(
      "Invalid email or password",
      "INVALID_CREDENTIALS"
    );
  }

  const isPasswordValid = await verifyPassword(
    input.password,
    user.passwordHash
  );

  if (!isPasswordValid) {
    throw new UnauthorizedError(
      "Invalid email or password",
      "INVALID_CREDENTIALS"
    );
  }

  const { passwordHash: _omitted, ...safeUser } = user;
  const token = signSessionToken({
    sub: safeUser.id,
    role: safeUser.role
  });

  return {
    account: serializeStudentAccount(safeUser),
    token
  };
}

export async function getStudentAccountById(
  userId: string
): Promise<StudentAccountPayload> {
  const prisma = getPrismaClient();

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: accountUserSelect
  });

  if (!user) {
    throw new NotFoundError("Student account was not found");
  }

  return serializeStudentAccount(user);
}

export async function getPrivacyConsentSummary(
  userId: string
): Promise<PrivacyConsentSummary> {
  const account = await getStudentAccountById(userId);
  return {
    privacyPolicyVersion: account.user.privacyPolicyVersion ?? null,
    privacyConsentAt: account.user.privacyConsentAt ?? null,
    termsAcceptedAt: account.user.termsAcceptedAt ?? null,
    aiProcessingConsent: account.user.aiProcessingConsent ?? true,
    emailAlertsEnabled: account.preference?.emailAlertsEnabled ?? true,
    realtimeAlertsEnabled: account.preference?.realtimeAlertsEnabled ?? true,
    telegramAlertsEnabled: account.preference?.telegramAlertsEnabled ?? false
  };
}

export async function updatePrivacyConsent(
  userId: string,
  input: UpdatePrivacyConsentBody
): Promise<PrivacyConsentSummary> {
  const prisma = getPrismaClient();
  const existing = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true }
  });

  if (!existing) {
    throw new NotFoundError("Student account was not found");
  }

  const now = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: {
        ...(input.acceptLatestPolicy
          ? {
              privacyPolicyVersion: CURRENT_PRIVACY_POLICY_VERSION,
              privacyConsentAt: now,
              termsAcceptedAt: now
            }
          : {}),
        ...(input.aiProcessingConsent !== undefined
          ? { aiProcessingConsent: input.aiProcessingConsent }
          : {})
      }
    });

    const hasPreferencePatch =
      input.emailAlertsEnabled !== undefined ||
      input.realtimeAlertsEnabled !== undefined ||
      input.telegramAlertsEnabled !== undefined;

    if (hasPreferencePatch) {
      await tx.userPreference.upsert({
        where: { userId },
        create: {
          userId,
          emailAlertsEnabled: input.emailAlertsEnabled ?? true,
          realtimeAlertsEnabled: input.realtimeAlertsEnabled ?? true,
          telegramAlertsEnabled: input.telegramAlertsEnabled ?? false,
          ...(input.telegramAlertsEnabled ? { telegramOptedInAt: now } : {})
        },
        update: {
          ...(input.emailAlertsEnabled !== undefined
            ? { emailAlertsEnabled: input.emailAlertsEnabled }
            : {}),
          ...(input.realtimeAlertsEnabled !== undefined
            ? { realtimeAlertsEnabled: input.realtimeAlertsEnabled }
            : {}),
          ...(input.telegramAlertsEnabled !== undefined
            ? {
                telegramAlertsEnabled: input.telegramAlertsEnabled,
                ...(input.telegramAlertsEnabled
                  ? { telegramOptedInAt: now }
                  : { telegramOptedInAt: null })
              }
            : {})
        }
      });
    }
  });

  return getPrivacyConsentSummary(userId);
}

export async function exportStudentAccountData(
  userId: string
): Promise<AccountDataExport> {
  const prisma = getPrismaClient();
  const account = await getStudentAccountById(userId);

  const [resumes, savedJobs, savedSearches, applications, notificationsCount] =
    await Promise.all([
      prisma.resume.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          title: true,
          fileName: true,
          mimeType: true,
          fileSizeBytes: true,
          parseStatus: true,
          parsedSkills: true,
          reviewedData: true,
          isPrimary: true,
          createdAt: true
        }
      }),
      prisma.savedJob.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        select: {
          jobId: true,
          notes: true,
          createdAt: true,
          job: {
            select: {
              title: true,
              company: { select: { name: true } }
            }
          }
        }
      }),
      prisma.savedSearch.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" }
      }),
      prisma.application.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          status: true,
          externalApplyUrl: true,
          appliedAt: true,
          createdAt: true,
          job: {
            select: {
              title: true,
              company: { select: { name: true } }
            }
          }
        }
      }),
      prisma.notification.count({ where: { userId } })
    ]);

  return {
    exportedAt: new Date().toISOString(),
    user: account.user,
    profile: account.profile,
    preference: account.preference,
    resumes: resumes.map((r) => ({
      id: r.id,
      title: r.title,
      fileName: r.fileName,
      mimeType: r.mimeType,
      fileSizeBytes: r.fileSizeBytes,
      parseStatus: r.parseStatus,
      parsedSkills: r.parsedSkills,
      reviewedData: (r.reviewedData as StructuredResumeData | null) ?? null,
      isPrimary: r.isPrimary,
      createdAt: r.createdAt.toISOString()
    })),
    savedJobsCount: savedJobs.length,
    savedJobs: savedJobs.map((s) => ({
      jobId: s.jobId,
      jobTitle: s.job.title,
      companyName: s.job.company.name,
      notes: s.notes,
      createdAt: s.createdAt.toISOString()
    })),
    savedSearches: savedSearches.map((s) => ({
      id: s.id,
      userId: s.userId,
      name: s.name,
      queryFilters:
        (s.queryFilters as AccountDataExport["savedSearches"][number]["queryFilters"]) ??
        {},
      alertsEnabled: s.alertsEnabled,
      minMatchScore: s.minMatchScore,
      gradYears: s.gradYears,
      lastTriggeredAt: s.lastTriggeredAt
        ? s.lastTriggeredAt.toISOString()
        : null,
      createdAt: s.createdAt.toISOString(),
      updatedAt: s.updatedAt.toISOString()
    })),
    applications: applications.map((a) => ({
      id: a.id,
      jobTitle: a.job.title,
      companyName: a.job.company.name,
      status: a.status,
      externalApplyUrl: a.externalApplyUrl,
      appliedAt: a.appliedAt ? a.appliedAt.toISOString() : null,
      createdAt: a.createdAt.toISOString()
    })),
    notificationsCount
  };
}

export async function deleteStudentAccount(
  userId: string,
  input: DeleteAccountBody
): Promise<{ deleted: true; deletedResumeObjects: number }> {
  const prisma = getPrismaClient();
  const logger = getLogger();

  const existing = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      passwordHash: true,
      resumes: {
        select: {
          id: true,
          storageKey: true,
          storageProvider: true
        }
      }
    }
  });

  if (!existing) {
    throw new NotFoundError("Student account was not found");
  }

  if (existing.passwordHash) {
    if (!input.password) {
      throw new AppError("Password confirmation is required to delete account", {
        statusCode: 400,
        code: "PASSWORD_REQUIRED"
      });
    }
    const valid = await verifyPassword(input.password, existing.passwordHash);
    if (!valid) {
      throw new UnauthorizedError(
        "Password confirmation failed",
        "INVALID_CREDENTIALS"
      );
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.job.updateMany({
      where: { flaggedById: userId },
      data: { flaggedById: null }
    });
    await tx.user.delete({
      where: { id: userId }
    });
  });

  let deletedResumeObjects = 0;
  for (const resume of existing.resumes) {
    try {
      const storage = getPrivateObjectStorageForProvider(
        resume.storageProvider
      );
      await storage.deleteObject(resume.storageKey);
      deletedResumeObjects += 1;
    } catch (err) {
      logger.warn(
        {
          resumeId: resume.id,
          storageProvider: resume.storageProvider,
          err: err instanceof Error ? err.message : String(err)
        },
        "Failed purging resume file during account deletion"
      );
    }
  }

  return {
    deleted: true,
    deletedResumeObjects
  };
}

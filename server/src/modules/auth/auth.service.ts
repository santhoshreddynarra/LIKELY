import type {
  AuthUser,
  StudentAccountPayload,
  StudentProfileSummary,
  UserPreferenceSummary
} from "@likely/shared";
import type { Prisma } from "@prisma/client";
import { getPrismaClient } from "../../config/prisma";
import { signSessionToken } from "../../services/authToken";
import { hashPassword, verifyPassword } from "../../services/password";
import {
  ConflictError,
  NotFoundError,
  UnauthorizedError
} from "../../utils/appError";
import type { LoginBody, RegisterBody } from "./auth.schema";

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

  const createdUser = await prisma.$transaction(async (tx) => {
    return tx.user.create({
      data: {
        email: normalizedEmail,
        fullName: input.fullName.trim(),
        passwordHash,
        role: "STUDENT",
        onboardingCompleted: false,
        onboardingStep: 1,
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

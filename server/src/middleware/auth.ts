import type { AuthUser } from "@likely/shared";
import type { NextFunction, Request, Response } from "express";
import { getEnv } from "../config/env";
import { getPrismaClient } from "../config/prisma";
import {
  clearSessionCookie,
  verifySessionToken
} from "../services/authToken";
import { ForbiddenError, UnauthorizedError } from "../utils/appError";

const authUserSelect = {
  id: true,
  email: true,
  fullName: true,
  role: true,
  isEmailVerified: true,
  onboardingCompleted: true,
  onboardingStep: true,
  onboardingCompletedAt: true,
  createdAt: true,
  updatedAt: true
} as const;

export function getAuthUser(res: Response): AuthUser {
  const authUser = res.locals.authUser as AuthUser | undefined;
  if (!authUser) {
    throw new UnauthorizedError("Authentication required");
  }
  return authUser;
}

export function getOptionalAuthUser(res: Response): AuthUser | null {
  return (res.locals.authUser as AuthUser | undefined) ?? null;
}

async function resolveSessionUser(token: string): Promise<AuthUser | null> {
  const claims = verifySessionToken(token);
  const prisma = getPrismaClient();

  const user = await prisma.user.findUnique({
    where: { id: claims.sub },
    select: authUserSelect
  });

  if (!user) {
    return null;
  }

  return {
    ...user,
    onboardingCompletedAt: user.onboardingCompletedAt
      ? user.onboardingCompletedAt.toISOString()
      : null,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString()
  };
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const env = getEnv();
    const token = req.cookies?.[env.AUTH_COOKIE_NAME] as string | undefined;

    if (!token) {
      throw new UnauthorizedError(
        "Please sign in to continue",
        "AUTH_REQUIRED"
      );
    }

    const user = await resolveSessionUser(token);
    if (!user) {
      clearSessionCookie(res);
      throw new UnauthorizedError(
        "Session is no longer valid",
        "INVALID_SESSION"
      );
    }

    res.locals.authUser = user;
    next();
  } catch (err) {
    next(err);
  }
}

export function requireAdmin(
  _req: Request,
  res: Response,
  next: NextFunction
): void {
  const authUser = getOptionalAuthUser(res);
  if (!authUser) {
    next(new UnauthorizedError("Please sign in to continue", "AUTH_REQUIRED"));
    return;
  }

  if (authUser.role !== "ADMIN") {
    next(new ForbiddenError("Administrator privileges required"));
    return;
  }

  next();
}

export async function optionalAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const env = getEnv();
    const token = req.cookies?.[env.AUTH_COOKIE_NAME] as string | undefined;

    if (token) {
      const user = await resolveSessionUser(token);
      if (user) {
        res.locals.authUser = user;
      }
    }
  } catch {
    // Public routes continue unauthenticated if cookie is expired or invalid
  }
  next();
}

import type { AuthUser } from "@likely/shared";
import type { NextFunction, Request, Response } from "express";
import { getEnv } from "../config/env";
import { getPrismaClient } from "../config/prisma";
import {
  clearSessionCookie,
  verifySessionToken
} from "../services/authToken";
import { UnauthorizedError } from "../utils/appError";

export function getAuthUser(res: Response): AuthUser {
  const authUser = res.locals.authUser as AuthUser | undefined;
  if (!authUser) {
    throw new UnauthorizedError("Authentication required");
  }
  return authUser;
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

    const claims = verifySessionToken(token);
    const prisma = getPrismaClient();

    const user = await prisma.user.findUnique({
      where: { id: claims.sub },
      select: {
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
      }
    });

    if (!user) {
      clearSessionCookie(res);
      throw new UnauthorizedError(
        "Session is no longer valid",
        "INVALID_SESSION"
      );
    }

    const serializedUser: AuthUser = {
      ...user,
      onboardingCompletedAt: user.onboardingCompletedAt
        ? user.onboardingCompletedAt.toISOString()
        : null,
      createdAt: user.createdAt.toISOString(),
      updatedAt: user.updatedAt.toISOString()
    };

    res.locals.authUser = serializedUser;
    next();
  } catch (err) {
    next(err);
  }
}

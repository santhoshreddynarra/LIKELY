import type { UserRole } from "@likely/shared";
import type { CookieOptions, Response } from "express";
import jwt, { type SignOptions } from "jsonwebtoken";
import { getEnv } from "../config/env";
import { UnauthorizedError } from "../utils/appError";

export interface SessionTokenPayload {
  sub: string;
  role: UserRole;
}

const DEFAULT_COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

function parseDurationToMs(duration: string): number {
  const match = /^(\d+)([smhd])$/i.exec(duration.trim());
  if (!match) {
    return DEFAULT_COOKIE_MAX_AGE_MS;
  }

  const amount = Number(match[1]);
  const unit = match[2]?.toLowerCase();

  switch (unit) {
    case "s":
      return amount * 1000;
    case "m":
      return amount * 60 * 1000;
    case "h":
      return amount * 60 * 60 * 1000;
    case "d":
      return amount * 24 * 60 * 60 * 1000;
    default:
      return DEFAULT_COOKIE_MAX_AGE_MS;
  }
}

export function signSessionToken(payload: SessionTokenPayload): string {
  const env = getEnv();
  const options: SignOptions = {
    expiresIn: env.JWT_EXPIRES_IN as SignOptions["expiresIn"]
  };
  return jwt.sign(payload, env.JWT_SECRET, options);
}

export function verifySessionToken(token: string): SessionTokenPayload {
  const env = getEnv();
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET);
    if (
      typeof decoded !== "object" ||
      decoded === null ||
      typeof decoded.sub !== "string" ||
      (decoded.role !== "STUDENT" && decoded.role !== "ADMIN")
    ) {
      throw new UnauthorizedError("Invalid session token", "INVALID_SESSION");
    }

    return {
      sub: decoded.sub,
      role: decoded.role
    };
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      throw err;
    }
    throw new UnauthorizedError("Session expired or invalid", "INVALID_SESSION");
  }
}

export function getBaseCookieOptions(): CookieOptions {
  const env = getEnv();
  return {
    httpOnly: true,
    sameSite: env.cookieSameSite,
    secure: env.cookieSecure,
    ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
    path: "/"
  };
}

export function setSessionCookie(res: Response, token: string): void {
  const env = getEnv();
  res.cookie(env.AUTH_COOKIE_NAME, token, {
    ...getBaseCookieOptions(),
    maxAge: parseDurationToMs(env.JWT_EXPIRES_IN)
  });
}

export function clearSessionCookie(res: Response): void {
  const env = getEnv();
  res.clearCookie(env.AUTH_COOKIE_NAME, getBaseCookieOptions());
}

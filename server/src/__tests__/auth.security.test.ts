import { beforeAll, describe, expect, it } from "vitest";
import { resetEnvCacheForTests } from "../config/env";
import { loginBodySchema, registerBodySchema } from "../modules/auth/auth.schema";
import { updateProfileBodySchema } from "../modules/profile/profile.schema";
import {
  getBaseCookieOptions,
  signSessionToken,
  verifySessionToken
} from "../services/authToken";
import { hashPassword, verifyPassword } from "../services/password";

beforeAll(() => {
  process.env.NODE_ENV = "test";
  process.env.DATABASE_URL =
    process.env.DATABASE_URL ||
    "postgresql://likely:likely_dev_password@localhost:5432/likely_dev?schema=public";
  process.env.JWT_SECRET =
    process.env.JWT_SECRET ||
    "test-only-jwt-signing-key-minimum-32-chars";
});

describe("Auth security & Zod schemas", () => {
  it("hashes password securely with bcrypt without storing plain text", async () => {
    const plain = "StrongPass123";
    const hashed = await hashPassword(plain);

    expect(hashed).not.toBe(plain);
    expect(hashed.startsWith("$2")).toBe(true);
    await expect(verifyPassword(plain, hashed)).resolves.toBe(true);
    await expect(verifyPassword("WrongPass123", hashed)).resolves.toBe(false);
  });

  it("signs and verifies JWT session tokens and rejects tampered tokens", () => {
    const token = signSessionToken({ sub: "user_123", role: "STUDENT" });
    const claims = verifySessionToken(token);

    expect(claims).toEqual({ sub: "user_123", role: "STUDENT" });
    expect(() => verifySessionToken(`${token}tampered`)).toThrow();
  });

  it("uses HttpOnly, Secure, SameSite=None session cookies by default in production", () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevSameSite = process.env.COOKIE_SAME_SITE;
    const prevSecure = process.env.COOKIE_SECURE;

    process.env.NODE_ENV = "production";
    delete process.env.COOKIE_SAME_SITE;
    delete process.env.COOKIE_SECURE;
    resetEnvCacheForTests();

    try {
      expect(getBaseCookieOptions()).toEqual({
        httpOnly: true,
        sameSite: "none",
        secure: true,
        path: "/"
      });
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      if (prevSameSite === undefined) {
        delete process.env.COOKIE_SAME_SITE;
      } else {
        process.env.COOKIE_SAME_SITE = prevSameSite;
      }
      if (prevSecure === undefined) {
        delete process.env.COOKIE_SECURE;
      } else {
        process.env.COOKIE_SECURE = prevSecure;
      }
      resetEnvCacheForTests();
    }
  });

  it("validates register and login schemas", () => {
    const regOk = registerBodySchema.safeParse({
      fullName: "Aarav Sharma",
      email: "  Aarav.Sharma@Example.IN ",
      password: "Password123"
    });
    expect(regOk.success).toBe(true);
    if (regOk.success) {
      expect(regOk.data.email).toBe("aarav.sharma@example.in");
    }

    const weakPass = registerBodySchema.safeParse({
      fullName: "Aarav Sharma",
      email: "aarav@example.in",
      password: "onlyletters"
    });
    expect(weakPass.success).toBe(false);

    const loginMissing = loginBodySchema.safeParse({
      email: "bad-email",
      password: ""
    });
    expect(loginMissing.success).toBe(false);
  });

  it("normalizes empty optional strings to null and deduplicates arrays in profile schema", () => {
    const parsed = updateProfileBodySchema.safeParse({
      collegeName: "NIT Trichy",
      cgpa: "",
      linkedinUrl: "",
      skills: ["TypeScript", "typescript", " Node.js "],
      preferredRoles: ["Backend Engineer", "backend engineer"],
      preferredWorkModes: ["REMOTE", "HYBRID"],
      preferredTypes: ["INTERNSHIP"]
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.cgpa).toBeNull();
      expect(parsed.data.linkedinUrl).toBeNull();
      expect(parsed.data.skills).toEqual(["TypeScript", "Node.js"]);
      expect(parsed.data.preferredRoles).toEqual(["Backend Engineer"]);
    }
  });
});

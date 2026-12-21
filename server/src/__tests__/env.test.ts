import { describe, expect, it } from "vitest";
import { parseEnv } from "../config/env";

const TEST_JWT_SECRET = "test-only-jwt-signing-key-minimum-32-chars";

describe("parseEnv", () => {
  it("parses valid environment variables and applies defaults", () => {
    const parsed = parseEnv({
      DATABASE_URL: "postgresql://likely:pass@localhost:5432/likely_dev",
      CORS_ORIGINS: "http://localhost:5173/, https://likely-cyan.vercel.app/",
      JWT_SECRET: TEST_JWT_SECRET
    });

    expect(parsed.NODE_ENV).toBe("development");
    expect(parsed.PORT).toBe(4000);
    expect(parsed.API_VERSION).toBe("v1");
    expect(parsed.REDIS_URL).toBeUndefined();
    expect(parsed.AUTH_COOKIE_NAME).toBe("likely_session");
    expect(parsed.cookieSecure).toBe(false);
    expect(parsed.corsOriginsList).toEqual([
      "http://localhost:5173",
      "https://likely-cyan.vercel.app"
    ]);
  });

  it("throws when DATABASE_URL or JWT_SECRET is missing", () => {
    expect(() => parseEnv({})).toThrow(/DATABASE_URL/);
    expect(() =>
      parseEnv({
        DATABASE_URL: "postgresql://likely:pass@localhost:5432/likely_dev"
      })
    ).toThrow(/JWT_SECRET/);
  });

  it("coerces PORT and rejects invalid port numbers", () => {
    expect(() =>
      parseEnv({
        DATABASE_URL: "postgresql://likely:pass@localhost:5432/likely_dev",
        JWT_SECRET: TEST_JWT_SECRET,
        PORT: "70000"
      })
    ).toThrow(/Invalid environment configuration/);
  });

  it("forces cookieSecure=true when COOKIE_SAME_SITE=none and disables rate limits by default in test", () => {
    const crossOriginProd = parseEnv({
      NODE_ENV: "production",
      DATABASE_URL: "postgresql://likely:pass@localhost:5432/likely_prod",
      JWT_SECRET: TEST_JWT_SECRET,
      COOKIE_SAME_SITE: "none",
      COOKIE_SECURE: "false"
    });
    expect(crossOriginProd.cookieSameSite).toBe("none");
    expect(crossOriginProd.cookieSecure).toBe(true);
    expect(crossOriginProd.rateLimitEnabled).toBe(true);

    const testEnv = parseEnv({
      NODE_ENV: "test",
      DATABASE_URL: "postgresql://likely:pass@localhost:5432/likely_dev",
      JWT_SECRET: TEST_JWT_SECRET
    });
    expect(testEnv.rateLimitEnabled).toBe(false);
  });
});

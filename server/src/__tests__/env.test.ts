import { describe, expect, it } from "vitest";
import { isCorsOriginAllowed, parseEnv } from "../config/env";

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

  it("matches exact and wildcard Vercel preview origins safely without allowing bare wildcard", () => {
    const allowed = [
      "https://likely-cyan.vercel.app",
      "https://likely-*-santhoshreddynarra45-3425s-projects.vercel.app",
      "*"
    ];

    expect(
      isCorsOriginAllowed("https://likely-cyan.vercel.app", allowed, "production")
    ).toBe(true);
    expect(
      isCorsOriginAllowed(
        "https://likely-izzqst6zi-santhoshreddynarra45-3425s-projects.vercel.app",
        allowed,
        "production"
      )
    ).toBe(true);
    expect(
      isCorsOriginAllowed("https://evil.example.com", allowed, "production")
    ).toBe(false);
    expect(
      isCorsOriginAllowed("https://evil.vercel.app", allowed, "production")
    ).toBe(false);

    const prodEnv = parseEnv({
      NODE_ENV: "production",
      DATABASE_URL: "postgresql://likely:pass@localhost:5432/likely_prod",
      JWT_SECRET: TEST_JWT_SECRET
    });
    expect(prodEnv.cookieSameSite).toBe("none");
    expect(prodEnv.cookieSecure).toBe(true);
    expect(
      isCorsOriginAllowed(
        "https://likely-cyan.vercel.app",
        prodEnv.corsOriginsList,
        "production"
      )
    ).toBe(true);
    expect(
      isCorsOriginAllowed(
        "https://client-rmfagtdwr-santhoshreddynarra45-3425s-projects.vercel.app",
        prodEnv.corsOriginsList,
        "production"
      )
    ).toBe(true);
    expect(
      isCorsOriginAllowed(
        "https://arbitrary-other-app.vercel.app",
        prodEnv.corsOriginsList,
        "production"
      )
    ).toBe(false);
  });
});

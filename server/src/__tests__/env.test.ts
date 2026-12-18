import { describe, expect, it } from "vitest";
import { parseEnv } from "../config/env";

describe("parseEnv", () => {
  it("parses valid environment variables and applies defaults", () => {
    const parsed = parseEnv({
      DATABASE_URL: "postgresql://likely:pass@localhost:5432/likely_dev",
      CORS_ORIGINS: "http://localhost:5173, https://app.likely.in"
    });

    expect(parsed.NODE_ENV).toBe("development");
    expect(parsed.PORT).toBe(4000);
    expect(parsed.API_VERSION).toBe("v1");
    expect(parsed.REDIS_URL).toBeUndefined();
    expect(parsed.corsOriginsList).toEqual([
      "http://localhost:5173",
      "https://app.likely.in"
    ]);
  });

  it("throws when DATABASE_URL is missing", () => {
    expect(() => parseEnv({})).toThrow(/DATABASE_URL/);
  });

  it("coerces PORT and rejects invalid port numbers", () => {
    expect(() =>
      parseEnv({
        DATABASE_URL: "postgresql://likely:pass@localhost:5432/likely_dev",
        PORT: "70000"
      })
    ).toThrow(/Invalid environment configuration/);
  });
});

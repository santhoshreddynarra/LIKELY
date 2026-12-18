import { describe, expect, it } from "vitest";
import { redactSensitiveJson } from "../modules/admin/admin.sanitizer";

describe("Phase 9 Admin Secret Sanitizer (redactSensitiveJson)", () => {
  it("returns null for null, undefined, primitives, and arrays", () => {
    expect(redactSensitiveJson(null)).toBeNull();
    expect(redactSensitiveJson(undefined)).toBeNull();
    expect(redactSensitiveJson("secret-string")).toBeNull();
    expect(redactSensitiveJson(123)).toBeNull();
    expect(redactSensitiveJson(["a", "b"])).toBeNull();
  });

  it("redacts sensitive keys while preserving operational whitelist keys", () => {
    const input = {
      board_token: "acme-india-boards",
      company_name: "Acme India",
      company_slug: "acme-india",
      early_career_only: true,
      india_only: true,
      adapter_type: "greenhouse",
      rateLimitMs: 1500,
      respectRobotsTxt: true,
      apiKey: "sk-live-very-secret-key",
      api_key: "another-key",
      secret: "top-secret",
      webhookSecret: "whsec_12345",
      accessToken: "tok_999",
      password: "Password123!",
      authorization: "Basic dXNlcjpwYXNz",
      cookie: "likely_token=abc",
      credential: { clientId: "id", clientSecret: "cs" },
      private_key: "-----BEGIN PRIVATE KEY-----",
      signature: "sig_abc",
      dsn: "postgresql://likely:secret@db.internal:5432/likely",
      connectionString: "redis://default:secret@redis.internal:6379"
    };

    const sanitized = redactSensitiveJson(input);
    expect(sanitized).not.toBeNull();

    // Whitelisted operational fields remain intact
    expect(sanitized?.board_token).toBe("acme-india-boards");
    expect(sanitized?.company_name).toBe("Acme India");
    expect(sanitized?.company_slug).toBe("acme-india");
    expect(sanitized?.early_career_only).toBe(true);
    expect(sanitized?.india_only).toBe(true);
    expect(sanitized?.adapter_type).toBe("greenhouse");
    expect(sanitized?.rateLimitMs).toBe(1500);
    expect(sanitized?.respectRobotsTxt).toBe(true);

    // Sensitive fields are redacted
    expect(sanitized?.apiKey).toBe("[REDACTED]");
    expect(sanitized?.api_key).toBe("[REDACTED]");
    expect(sanitized?.secret).toBe("[REDACTED]");
    expect(sanitized?.webhookSecret).toBe("[REDACTED]");
    expect(sanitized?.accessToken).toBe("[REDACTED]");
    expect(sanitized?.password).toBe("[REDACTED]");
    expect(sanitized?.authorization).toBe("[REDACTED]");
    expect(sanitized?.cookie).toBe("[REDACTED]");
    expect(sanitized?.credential).toBe("[REDACTED]");
    expect(sanitized?.private_key).toBe("[REDACTED]");
    expect(sanitized?.signature).toBe("[REDACTED]");
    expect(sanitized?.dsn).toBe("[REDACTED]");
    expect(sanitized?.connectionString).toBe("[REDACTED]");
  });

  it("masks inline Bearer tokens and URL userinfo credentials in nested objects and arrays", () => {
    const input = {
      selectors: {
        jobCard: ".job-card",
        note: "Upstream returned Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.payload.sig"
      },
      endpoints: [
        "https://ingestUser:superPass123@api.partner.invalid/v1/jobs",
        "postgresql://dbuser:dbpass@localhost:5432/likely_dev",
        "https://public.careers.invalid/jobs"
      ]
    };

    const sanitized = redactSensitiveJson(input);
    const selectors = sanitized?.selectors as Record<string, unknown>;
    const endpoints = sanitized?.endpoints as string[];

    expect(selectors.jobCard).toBe(".job-card");
    expect(selectors.note).toBe("Upstream returned Bearer [REDACTED]");
    expect(endpoints[0]).toBe("https://[REDACTED]@api.partner.invalid/v1/jobs");
    expect(endpoints[1]).toBe("postgresql://[REDACTED]@localhost:5432/likely_dev");
    expect(endpoints[2]).toBe("https://public.careers.invalid/jobs");
  });

  it("truncates deeply nested structures beyond depth 6", () => {
    const deep = {
      a: { b: { c: { d: { e: { f: { g: { h: "too-deep" } } } } } } }
    };

    const sanitized = redactSensitiveJson(deep) as Record<string, any>;
    expect(sanitized.a.b.c.d.e.f.g).toBe("[TRUNCATED]");
  });
});

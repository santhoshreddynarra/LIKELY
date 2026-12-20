import {
  detectSourcePlatform,
  isValidExternalJobUrl,
  resolveJobExternalApplicationUrl,
  sanitizeExternalJobUrl
} from "@likely/shared";
import { describe, expect, it } from "vitest";

describe("External job URL validation and resolution", () => {
  it("accepts valid HTTPS company, ATS, and job board URLs", () => {
    expect(
      isValidExternalJobUrl(
        "https://boards.greenhouse.io/razorpay/jobs/123456"
      )
    ).toBe(true);
    expect(
      isValidExternalJobUrl("https://www.linkedin.com/jobs/view/4012345678/")
    ).toBe(true);
    expect(
      isValidExternalJobUrl("https://careers.zerodha.com/apply/sde-intern")
    ).toBe(true);
  });

  it("rejects example.invalid, example.com, localhost, non-http, and empty URLs", () => {
    expect(
      isValidExternalJobUrl("https://example.invalid/apply/vervestack-fe-intern")
    ).toBe(false);
    expect(isValidExternalJobUrl("https://sub.example.invalid/job")).toBe(false);
    expect(isValidExternalJobUrl("https://example.com/jobs/1")).toBe(false);
    expect(isValidExternalJobUrl("http://localhost:4000/apply")).toBe(false);
    expect(isValidExternalJobUrl("http://127.0.0.1:8080/apply")).toBe(false);
    expect(isValidExternalJobUrl("javascript:alert(1)")).toBe(false);
    expect(isValidExternalJobUrl("")).toBe(false);
    expect(isValidExternalJobUrl(null)).toBe(false);
    expect(sanitizeExternalJobUrl("https://example.invalid/foo")).toBeNull();
  });

  it("prefers direct applicationUrl, falls back to sourceUrl, and returns none when invalid or missing", () => {
    const directAndSource = resolveJobExternalApplicationUrl({
      applicationUrl: "https://careers.company.in/jobs/backend-intern",
      sourceUrl: "https://www.linkedin.com/jobs/view/999",
      applyUrl: "https://example.invalid/legacy"
    });
    expect(directAndSource).toEqual({
      url: "https://careers.company.in/jobs/backend-intern",
      kind: "application"
    });

    const sourceOnly = resolveJobExternalApplicationUrl({
      applicationUrl: null,
      applyUrl: "https://example.invalid/apply/broken",
      sourceUrl: "https://www.linkedin.com/jobs/view/999"
    });
    expect(sourceOnly).toEqual({
      url: "https://www.linkedin.com/jobs/view/999",
      kind: "source"
    });

    const missingOrInvalid = resolveJobExternalApplicationUrl({
      applicationUrl: null,
      applyUrl: "https://example.invalid/apply/vervestack-fe-intern",
      sourceUrl: "https://example.invalid/jobs/vervestack-fe-intern"
    });
    expect(missingOrInvalid).toEqual({
      url: null,
      kind: "none"
    });
  });

  it("detects sourcePlatform accurately from valid URLs or adapterType", () => {
    expect(
      detectSourcePlatform("https://www.linkedin.com/jobs/view/4012345")
    ).toBe("LinkedIn");
    expect(
      detectSourcePlatform("https://www.naukri.com/job-listings-123")
    ).toBe("Naukri");
    expect(
      detectSourcePlatform("https://boards.greenhouse.io/acme/jobs/1")
    ).toBe("Greenhouse");
    expect(detectSourcePlatform("https://jobs.lever.co/acme/1")).toBe("Lever");
    expect(detectSourcePlatform("https://careers.acme.in/roles/sde")).toBe(
      "Company Website"
    );
    expect(detectSourcePlatform("https://example.invalid/x", null, "ashby")).toBe(
      "Ashby"
    );
    expect(detectSourcePlatform("https://example.invalid/x")).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { step1ValidateJobForAlerts } from "../modules/alerts/alerts.pipeline";
import {
  buildEmailAlertContent,
  buildTelegramAlertContent
} from "../modules/alerts/alerts.transports";
import { doesJobMatchSavedSearch } from "../modules/alerts/savedSearchMatcher";
import type { SerializableJob } from "../modules/jobs/jobs.serializer";
import type { ComputedJobMatch } from "../modules/matching/matching.engine";

function makeMatch(
  overrides: Partial<ComputedJobMatch> = {}
): ComputedJobMatch {
  return {
    jobId: "job-1",
    userId: "user-1",
    resumeId: null,
    eligibilityStatus: "ELIGIBLE",
    overallScore: 82,
    skillScore: 34,
    educationScore: 30,
    roleScore: 10,
    locationScore: 8,
    semanticSimilarity: 0.65,
    matchedSkills: ["TypeScript", "PostgreSQL"],
    missingRequiredSkills: [],
    preferredSkills: [],
    explanation: {
      eligibilitySummary: "Eligible",
      hardChecks: [],
      components: [],
      matchedPreferredSkills: [],
      relatedSkills: [],
      semanticSimilarity: 0.65,
      highlights: [],
      gaps: [],
      studentSourcesUsed: {
        hasProfile: true,
        primaryResumeId: null,
        primaryResumeTitle: null
      }
    },
    studentSnapshotHash: "sh",
    jobSnapshotHash: "jh",
    ...overrides
  };
}

const sampleJob = {
  id: "job-1",
  title: "Backend Node.js Intern",
  description: "Build APIs in TypeScript and PostgreSQL.",
  companyName: "Razorflow India",
  opportunityType: "INTERNSHIP" as const,
  workMode: "HYBRID" as const,
  location: "Bengaluru, Karnataka",
  isIndiaRemote: false,
  stipendMin: 45000,
  stipendMax: 55000,
  ctcMinLpa: null,
  ctcMaxLpa: null,
  eligibleBranches: ["CSE", "IT"],
  eligibleDegrees: ["B.Tech", "M.Tech"],
  eligibleGradYears: [2027],
  skills: [
    { name: "TypeScript", normalizedName: "typescript" },
    { name: "PostgreSQL", normalizedName: "postgresql" }
  ]
};

describe("Phase 7 Saved Search & Graduation-Year Matcher Unit Tests", () => {
  it("matches jobs satisfying saved search filters, city aliases, skill aliases, and grad-year criteria", () => {
    const ok = doesJobMatchSavedSearch(
      sampleJob,
      {
        queryFilters: {
          search: "Backend",
          opportunityType: "INTERNSHIP",
          workMode: "HYBRID",
          gradYear: 2027,
          degree: "B.Tech",
          branch: "Computer Science",
          location: "Bangalore",
          skills: "TS, Postgres",
          minStipendInr: 40000,
          hasCompensation: true
        },
        gradYears: [2027],
        minMatchScore: 75
      },
      makeMatch({ overallScore: 82, eligibilityStatus: "ELIGIBLE" })
    );

    expect(ok).toBe(true);
  });

  it("blocks ineligible jobs, batch mismatches, and scores below saved search threshold", () => {
    expect(
      doesJobMatchSavedSearch(
        sampleJob,
        { queryFilters: {}, gradYears: [], minMatchScore: 50 },
        makeMatch({ eligibilityStatus: "INELIGIBLE", overallScore: 88 })
      )
    ).toBe(false);

    expect(
      doesJobMatchSavedSearch(
        sampleJob,
        { queryFilters: { gradYear: 2026 }, gradYears: [2026], minMatchScore: null },
        makeMatch({ eligibilityStatus: "ELIGIBLE", overallScore: 90 })
      )
    ).toBe(false);

    expect(
      doesJobMatchSavedSearch(
        sampleJob,
        { queryFilters: {}, gradYears: [2027], minMatchScore: 85 },
        makeMatch({ eligibilityStatus: "ELIGIBLE", overallScore: 82 })
      )
    ).toBe(false);
  });
});

function makeAlertJob(overrides: Partial<SerializableJob> = {}): SerializableJob {
  const now = new Date();
  return {
    id: "job-alert-1",
    title: "Backend Intern",
    slug: "backend-intern",
    companyId: "comp-1",
    sourceId: null,
    externalId: null,
    canonicalUrl: "https://boards.greenhouse.io/razorpay/jobs/123",
    applyUrl: "https://boards.greenhouse.io/razorpay/jobs/123",
    applicationUrl: "https://boards.greenhouse.io/razorpay/jobs/123",
    sourceUrl: "https://www.linkedin.com/jobs/view/123",
    sourcePlatform: "Greenhouse",
    opportunityType: "INTERNSHIP",
    workMode: "HYBRID",
    status: "ACTIVE",
    location: "Bengaluru, Karnataka",
    isIndiaRemote: false,
    stipendMin: 45000,
    stipendMax: 55000,
    ctcMinLpa: null,
    ctcMaxLpa: null,
    currency: "INR",
    durationMonths: 6,
    minCgpa: 7.0,
    maxActiveBacklogs: 0,
    eligibleBranches: ["CSE"],
    eligibleDegrees: ["B.Tech"],
    eligibleGradYears: [2027],
    description: "Build backend services.",
    eligibilityNotes: null,
    contentHash: null,
    lastSeenAt: null,
    missingRunCount: 0,
    needsReview: false,
    reviewReason: null,
    flaggedAt: null,
    flaggedById: null,
    closedAt: null,
    deadlineAt: null,
    postedAt: now,
    createdAt: now,
    updatedAt: now,
    company: {
      id: "comp-1",
      name: "Razorpay",
      slug: "razorpay",
      websiteUrl: null,
      logoUrl: null,
      industry: "Fintech",
      headquarters: "Bengaluru",
      isVerified: true
    },
    skills: [],
    ...overrides
  };
}

describe("Alert URL validation & transport sanitization", () => {
  it("validates external application URLs in step1ValidateJobForAlerts", () => {
    expect(step1ValidateJobForAlerts(makeAlertJob()).valid).toBe(true);

    // Falls back cleanly to verified sourceUrl when direct applicationUrl is missing
    expect(
      step1ValidateJobForAlerts(
        makeAlertJob({
          applyUrl: "",
          applicationUrl: null,
          sourceUrl: "https://www.linkedin.com/jobs/view/987654"
        })
      ).valid
    ).toBe(true);

    // Rejects missing URLs
    const missing = step1ValidateJobForAlerts(
      makeAlertJob({
        applyUrl: "",
        applicationUrl: null,
        sourceUrl: null
      })
    );
    expect(missing.valid).toBe(false);

    // Rejects placeholder example.invalid and localhost URLs
    const placeholder = step1ValidateJobForAlerts(
      makeAlertJob({
        applyUrl: "https://example.invalid/apply/test",
        applicationUrl: "https://example.invalid/apply/test",
        sourceUrl: null
      })
    );
    expect(placeholder.valid).toBe(false);

    const loopback = step1ValidateJobForAlerts(
      makeAlertJob({
        applyUrl: "http://localhost:4000/apply",
        applicationUrl: null,
        sourceUrl: null
      })
    );
    expect(loopback.valid).toBe(false);
  });

  it("includes valid URLs in email and Telegram alerts and never outputs example.invalid", () => {
    const baseNotification = {
      id: "notif-1",
      userId: "user-1",
      jobId: "job-1",
      savedSearchId: null,
      type: "JOB_MATCH" as const,
      title: "Backend Intern at Razorpay",
      body: "Strong match for your profile.",
      matchScore: 88,
      eligibilityStatus: "ELIGIBLE" as const,
      isRead: false,
      readAt: null,
      metadata: null,
      deliveries: [],
      createdAt: new Date().toISOString()
    };

    const validEmail = buildEmailAlertContent({
      toEmail: "student@college.edu.in",
      studentName: "Riya",
      jobTitle: "Backend Intern",
      companyName: "Razorpay",
      location: "Bengaluru",
      workMode: "HYBRID",
      applyUrl: "https://boards.greenhouse.io/razorpay/jobs/123",
      notification: baseNotification
    });
    expect(validEmail.safeApplyUrl).toBe(
      "https://boards.greenhouse.io/razorpay/jobs/123"
    );
    expect(validEmail.html).toContain(
      'href="https://boards.greenhouse.io/razorpay/jobs/123"'
    );
    expect(validEmail.text).toContain(
      "Apply: https://boards.greenhouse.io/razorpay/jobs/123"
    );

    const validTelegram = buildTelegramAlertContent({
      chatId: "123456",
      studentName: "Riya",
      jobTitle: "Backend Intern",
      companyName: "Razorpay",
      location: "Bengaluru",
      workMode: "HYBRID",
      applyUrl: "https://boards.greenhouse.io/razorpay/jobs/123",
      notification: baseNotification
    });
    expect(validTelegram.safeApplyUrl).toBe(
      "https://boards.greenhouse.io/razorpay/jobs/123"
    );
    expect(validTelegram.text).toContain(
      '<a href="https://boards.greenhouse.io/razorpay/jobs/123">'
    );

    // Invalid placeholder & missing URLs must never emit example.invalid or <a href=...>
    for (const badUrl of ["https://example.invalid/apply/foo", "", "javascript:alert(1)"]) {
      const badEmail = buildEmailAlertContent({
        toEmail: "student@college.edu.in",
        studentName: "Riya",
        jobTitle: "Backend Intern",
        companyName: "Razorpay",
        location: "Bengaluru",
        workMode: "HYBRID",
        applyUrl: badUrl,
        notification: baseNotification
      });
      expect(badEmail.safeApplyUrl).toBeNull();
      expect(badEmail.html).not.toContain("example.invalid");
      expect(badEmail.html).not.toContain("<a href=");
      expect(badEmail.html).toContain("Application link unavailable");
      expect(badEmail.text).toContain("Application link unavailable");

      const badTelegram = buildTelegramAlertContent({
        chatId: "123456",
        studentName: "Riya",
        jobTitle: "Backend Intern",
        companyName: "Razorpay",
        location: "Bengaluru",
        workMode: "HYBRID",
        applyUrl: badUrl,
        notification: baseNotification
      });
      expect(badTelegram.safeApplyUrl).toBeNull();
      expect(badTelegram.text).not.toContain("example.invalid");
      expect(badTelegram.text).not.toContain("<a href=");
      expect(badTelegram.text).toContain("Application link unavailable");
    }
  });
});

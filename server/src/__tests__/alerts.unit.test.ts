import { describe, expect, it } from "vitest";
import { doesJobMatchSavedSearch } from "../modules/alerts/savedSearchMatcher";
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

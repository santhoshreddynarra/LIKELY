import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { JobSummary, StudentAccountPayload } from "@likely/shared";
import { ToastProvider } from "@/components/ui/Toast";
import { AuthProvider } from "@/features/auth/AuthContext";
import * as api from "@/lib/api";
import { DashboardPage } from "@/pages/DashboardPage";
import { JobDetailPage } from "@/pages/JobDetailPage";

const mockStudent: StudentAccountPayload = {
  user: {
    id: "u-match-1",
    email: "ananya@college.edu.in",
    fullName: "Ananya Nair",
    role: "STUDENT",
    isEmailVerified: false,
    onboardingCompleted: true,
    onboardingStep: 4,
    onboardingCompletedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  profile: {
    id: "prof-1",
    userId: "u-match-1",
    collegeName: "NIT Calicut",
    degree: "B.Tech",
    branch: "CSE",
    graduationYear: 2027,
    cgpa: 8.3,
    activeBacklogs: 0,
    city: "Bengaluru",
    state: "Karnataka",
    phone: null,
    skills: ["TypeScript", "React", "PostgreSQL"],
    linkedinUrl: null,
    githubUrl: null,
    portfolioUrl: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  preference: {
    id: "pref-1",
    userId: "u-match-1",
    preferredRoles: ["Backend Engineer"],
    preferredTypes: ["INTERNSHIP"],
    preferredWorkModes: ["HYBRID", "REMOTE"],
    preferredLocations: ["Bengaluru"],
    minStipendInr: 30000,
    minCtcLpa: null,
    emailAlertsEnabled: true,
    realtimeAlertsEnabled: true,
    digestFrequency: "DAILY",
    minMatchScore: 65,
    alertGradYears: [],
    includePossiblyEligibleAlerts: true,
    telegramAlertsEnabled: false,
    telegramChatId: null,
    telegramOptedInAt: null,
    maxAlertsPerDay: 10,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  }
};

const eligibleMatchedJob: JobSummary = {
  id: "job-elig-1",
  title: "Backend TypeScript Intern",
  slug: "backend-typescript-intern",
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
  minCgpa: 7.5,
  maxActiveBacklogs: 0,
  eligibleBranches: ["CSE", "IT"],
  eligibleDegrees: ["B.Tech"],
  eligibleGradYears: [2027],
  description: "Build resilient Node.js and TypeScript APIs backed by PostgreSQL.",
  eligibilityNotes: "Open to 2027 batch with 0 active backlogs.",
  applyUrl: "https://example.invalid/apply/backend-ts",
  deadlineAt: null,
  postedAt: new Date().toISOString(),
  isSaved: false,
  company: {
    id: "c1",
    name: "PayGrid India",
    slug: "paygrid-india",
    websiteUrl: null,
    logoUrl: null,
    industry: "Fintech",
    headquarters: "Bengaluru",
    isVerified: true
  },
  skills: [
    { id: "s1", name: "TypeScript", normalizedName: "typescript", isRequired: true },
    { id: "s2", name: "Node.js", normalizedName: "nodejs", isRequired: true },
    { id: "s3", name: "Docker", normalizedName: "docker", isRequired: false }
  ],
  match: {
    jobId: "job-elig-1",
    userId: "u-match-1",
    resumeId: "res-1",
    eligibilityStatus: "ELIGIBLE",
    overallScore: 86,
    skillScore: 30,
    educationScore: 30,
    roleScore: 16,
    locationScore: 10,
    matchedSkills: ["TypeScript"],
    missingRequiredSkills: ["Node.js"],
    preferredSkills: ["Docker"],
    isCached: false,
    computedAt: new Date().toISOString(),
    explanation: {
      eligibilitySummary: "Eligible: satisfies all 5 stated hard requirements.",
      hardChecks: [
        {
          criterion: "GRADUATION_YEAR",
          label: "Graduation Year",
          status: "MET",
          statedOnJob: true,
          requiredValue: "2027",
          studentValue: "2027",
          detail: "Your 2027 batch matches eligible batch (2027)."
        },
        {
          criterion: "MIN_CGPA",
          label: "Minimum CGPA",
          status: "MET",
          statedOnJob: true,
          requiredValue: ">= 7.5",
          studentValue: "8.3",
          detail: "Your CGPA (8.3) meets the >= 7.5 cutoff."
        }
      ],
      components: [
        {
          key: "skills",
          label: "Skill Match",
          weightPercent: 40,
          weightedScore: 30,
          rawScorePercent: 75,
          summary: "Matched 1/2 required skill(s)."
        },
        {
          key: "educationEligibility",
          label: "Education & Eligibility Fit",
          weightPercent: 30,
          weightedScore: 30,
          rawScorePercent: 100,
          summary: "Meets all 5 stated academic & eligibility criteria."
        },
        {
          key: "roleRelevance",
          label: "Role Relevance",
          weightPercent: 20,
          weightedScore: 16,
          rawScorePercent: 80,
          summary: "Aligned with Backend Engineer role."
        },
        {
          key: "locationWorkMode",
          label: "Location & Work Mode",
          weightPercent: 10,
          weightedScore: 10,
          rawScorePercent: 100,
          summary: "Matches Bengaluru + HYBRID."
        }
      ],
      matchedPreferredSkills: [],
      relatedSkills: [{ requiredSkill: "Node.js", matchedVia: "TypeScript" }],
      semanticSimilarity: 0.72,
      highlights: ["All stated hard eligibility rules pass."],
      gaps: ["Missing required skills: Node.js"],
      studentSourcesUsed: {
        hasProfile: true,
        primaryResumeId: "res-1",
        primaryResumeTitle: "Ananya Backend Resume"
      }
    }
  }
};

const ineligibleJob: JobSummary = {
  ...eligibleMatchedJob,
  id: "job-inelig-2",
  title: "Senior Graduate SDE (2025 Batch)",
  slug: "senior-sde-2025",
  eligibleGradYears: [2025],
  match: {
    ...eligibleMatchedJob.match!,
    jobId: "job-inelig-2",
    eligibilityStatus: "INELIGIBLE",
    overallScore: 42,
    educationScore: 0,
    explanation: {
      ...eligibleMatchedJob.match!.explanation,
      eligibilitySummary: "Ineligible: failed Graduation Year.",
      gaps: [
        "Ineligible batch: role targets 2025, your graduation year is 2027."
      ]
    }
  }
};

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ...actual,
    fetchCurrentAccount: vi.fn(),
    fetchRecommendedMatches: vi.fn(),
    fetchSavedJobs: vi.fn(),
    fetchResumes: vi.fn(),
    fetchJobByIdentifier: vi.fn(),
    recalculateMatches: vi.fn(),
    fetchNotifications: vi.fn().mockResolvedValue({
      success: true,
      data: { notifications: [], unreadCount: 0 },
      meta: { page: 1, limit: 5, total: 0, totalPages: 1 }
    })
  };
});

describe("Phase 6 Recommended Jobs Dashboard & Match Breakdown UI", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.fetchCurrentAccount).mockResolvedValue(mockStudent);
    vi.mocked(api.fetchSavedJobs).mockResolvedValue([]);
    vi.mocked(api.fetchResumes).mockResolvedValue([]);
    vi.mocked(api.recalculateMatches).mockResolvedValue({
      recalculatedCount: 2,
      eligibleCount: 1,
      possiblyEligibleCount: 0,
      ineligibleCount: 1,
      unknownCount: 0,
      computedAt: new Date().toISOString()
    });
  });

  it("renders recommended jobs dashboard with eligibility summary, toggle, and recalculate action", async () => {
    vi.mocked(api.fetchRecommendedMatches)
      .mockResolvedValueOnce({
        success: true,
        data: {
          jobs: [eligibleMatchedJob],
          summary: {
            totalActiveJobs: 2,
            eligibleCount: 1,
            possiblyEligibleCount: 0,
            ineligibleCount: 1,
            unknownCount: 0,
            cacheHits: 1,
            recalculated: 1,
            primaryResumeId: "res-1",
            primaryResumeTitle: "Ananya Backend Resume"
          }
        },
        meta: { page: 1, limit: 4, total: 1, totalPages: 1 }
      })
      .mockResolvedValue({
        success: true,
        data: {
          jobs: [eligibleMatchedJob, ineligibleJob],
          summary: {
            totalActiveJobs: 2,
            eligibleCount: 1,
            possiblyEligibleCount: 0,
            ineligibleCount: 1,
            unknownCount: 0,
            cacheHits: 2,
            recalculated: 0,
            primaryResumeId: "res-1",
            primaryResumeTitle: "Ananya Backend Resume"
          }
        },
        meta: { page: 1, limit: 4, total: 2, totalPages: 1 }
      });

    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } }
    });

    render(
      <QueryClientProvider client={client}>
        <ToastProvider>
          <AuthProvider>
            <MemoryRouter initialEntries={["/dashboard"]}>
              <DashboardPage />
            </MemoryRouter>
          </AuthProvider>
        </ToastProvider>
      </QueryClientProvider>
    );

    expect(
      await screen.findByText("Backend TypeScript Intern")
    ).toBeInTheDocument();
    expect(screen.getByText("86% match")).toBeInTheDocument();
    expect(screen.getByText("1 Eligible")).toBeInTheDocument();
    expect(screen.getByText("1 Ineligible")).toBeInTheDocument();
    expect(
      screen.getByText(/Resume: Ananya Backend Resume/i)
    ).toBeInTheDocument();

    // Toggle "Include ineligible" to surface flagged ineligible roles transparently
    fireEvent.click(screen.getByLabelText(/Include ineligible/i));
    expect(
      await screen.findByText("Senior Graduate SDE (2025 Batch)")
    ).toBeInTheDocument();
    expect(screen.getByText("Ineligible")).toBeInTheDocument();
    expect(
      screen.getByText(/role targets 2025, your graduation year is 2027/i)
    ).toBeInTheDocument();

    // Trigger manual recalculate
    fireEvent.click(screen.getByRole("button", { name: /^Recalculate$/i }));
    await waitFor(() => {
      expect(api.recalculateMatches).toHaveBeenCalledTimes(1);
    });
  });

  it("renders full hard eligibility checks and 40/30/20/10 score breakdown on JobDetailPage", async () => {
    vi.mocked(api.fetchJobByIdentifier).mockResolvedValue(eligibleMatchedJob);

    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } }
    });

    render(
      <QueryClientProvider client={client}>
        <ToastProvider>
          <AuthProvider>
            <MemoryRouter initialEntries={["/jobs/backend-typescript-intern"]}>
              <Routes>
                <Route path="/jobs/:identifier" element={<JobDetailPage />} />
              </Routes>
            </MemoryRouter>
          </AuthProvider>
        </ToastProvider>
      </QueryClientProvider>
    );

    expect(
      await screen.findByText(/A\. Hard Eligibility Evaluation/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Eligibility & Match Breakdown/i)
    ).toBeInTheDocument();
    expect(screen.getByText("86")).toBeInTheDocument();
    expect(
      screen.getByText(/B\. Transparent Relevance Breakdown \(40 \/ 30 \/ 20 \/ 10\)/i)
    ).toBeInTheDocument();
    expect(screen.getByText("30 / 40")).toBeInTheDocument();
    expect(screen.getByText("30 / 30")).toBeInTheDocument();
    expect(screen.getByText("16 / 20")).toBeInTheDocument();
    expect(screen.getByText("10 / 10")).toBeInTheDocument();
    expect(screen.getByText("Matched skills (1)")).toBeInTheDocument();
    expect(screen.getByText("Missing required (1)")).toBeInTheDocument();
    expect(screen.getByText("Preferred skills (1)")).toBeInTheDocument();
    expect(screen.getByText(/Semantic alignment:/i)).toBeInTheDocument();
  });
});

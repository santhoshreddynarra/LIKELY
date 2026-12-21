import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { JobSummary } from "@likely/shared";
import { ToastProvider } from "@/components/ui/Toast";
import { AuthProvider } from "@/features/auth/AuthContext";
import * as api from "@/lib/api";
import { JobDetailPage } from "@/pages/JobDetailPage";
import { JobsPage } from "@/pages/JobsPage";

const unknownFieldsJob: JobSummary = {
  id: "job-unknown",
  title: "Campus Engineering Trainee",
  slug: "campus-engineering-trainee",
  opportunityType: "INTERNSHIP",
  workMode: "HYBRID",
  status: "ACTIVE",
  location: "Pune, Maharashtra",
  isIndiaRemote: false,
  stipendMin: null,
  stipendMax: null,
  ctcMinLpa: null,
  ctcMaxLpa: null,
  currency: "INR",
  durationMonths: null,
  minCgpa: null,
  maxActiveBacklogs: null,
  eligibleBranches: [],
  eligibleDegrees: [],
  eligibleGradYears: [],
  description: "Work on internal developer workflows.",
  eligibilityNotes: null,
  applyUrl: "https://example.invalid/apply/trainee",
  deadlineAt: null,
  postedAt: null,
  isSaved: false,
  company: {
    id: "c1",
    name: "Neev Tech India",
    slug: "neev-tech-india",
    websiteUrl: "https://example.invalid/neev",
    logoUrl: null,
    industry: "SaaS",
    headquarters: "Pune, Maharashtra",
    isVerified: true
  },
  skills: []
};

const knownFieldsJob: JobSummary = {
  id: "job-known",
  title: "Backend Python Intern",
  slug: "backend-python-intern",
  opportunityType: "INTERNSHIP",
  workMode: "REMOTE",
  status: "ACTIVE",
  location: "Remote (India)",
  isIndiaRemote: true,
  stipendMin: 40000,
  stipendMax: 50000,
  ctcMinLpa: null,
  ctcMaxLpa: null,
  currency: "INR",
  durationMonths: 6,
  minCgpa: 7.5,
  maxActiveBacklogs: 0,
  eligibleBranches: ["CSE", "IT"],
  eligibleDegrees: ["B.Tech"],
  eligibleGradYears: [2027],
  description: "Build APIs in Python and PostgreSQL.",
  eligibilityNotes: "Open to 2027 batch.",
  applyUrl: "https://boards.greenhouse.io/razorflow/jobs/401",
  applicationUrl: "https://boards.greenhouse.io/razorflow/jobs/401",
  sourceUrl: "https://www.linkedin.com/jobs/view/401",
  sourcePlatform: "Greenhouse",
  deadlineAt: null,
  postedAt: new Date().toISOString(),
  isSaved: false,
  company: {
    id: "c2",
    name: "Razorflow India",
    slug: "razorflow-india",
    websiteUrl: null,
    logoUrl: null,
    industry: "Fintech",
    headquarters: "Bengaluru",
    isVerified: true
  },
  skills: [
    { id: "sk1", name: "Python", normalizedName: "python", isRequired: true }
  ]
};

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ...actual,
    fetchCurrentAccount: vi.fn(),
    fetchJobs: vi.fn(),
    fetchJobByIdentifier: vi.fn(),
    saveJob: vi.fn(),
    unsaveJob: vi.fn(),
    fetchSavedJobs: vi.fn().mockResolvedValue([]),
    fetchNotifications: vi.fn().mockResolvedValue({
      success: true,
      data: { notifications: [], unreadCount: 0 },
      meta: { page: 1, limit: 5, total: 0, totalPages: 1 }
    }),
    createSavedSearch: vi.fn()
  };
});

describe("Phase 4 Job Discovery & Job Detail Pages", () => {
  it("renders job cards with 'Not specified' for unknown fields for authenticated users", async () => {
    vi.mocked(api.fetchCurrentAccount).mockResolvedValue({
      user: {
        id: "u1",
        email: "dev@college.edu.in",
        fullName: "Dev Patel",
        role: "STUDENT",
        isEmailVerified: false,
        onboardingCompleted: true,
        onboardingStep: 4,
        onboardingCompletedAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      },
      profile: null,
      preference: null
    });
    vi.mocked(api.fetchJobs).mockResolvedValue({
      success: true,
      data: [knownFieldsJob, unknownFieldsJob],
      meta: { page: 1, limit: 10, total: 14, totalPages: 2 }
    });

    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } }
    });

    render(
      <QueryClientProvider client={client}>
        <ToastProvider>
          <AuthProvider>
            <MemoryRouter initialEntries={["/jobs"]}>
              <Routes>
                <Route path="/jobs" element={<JobsPage />} />
              </Routes>
            </MemoryRouter>
          </AuthProvider>
        </ToastProvider>
      </QueryClientProvider>
    );

    expect(
      await screen.findByText(/Campus Engineering Trainee/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/Backend Python Intern/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Not specified/i).length).toBeGreaterThanOrEqual(3);

    // Relevance toggle triggers fetchJobs with sort="relevance"
    fireEvent.click(screen.getByRole("button", { name: /^Relevance$/i }));
    expect(api.fetchJobs).toHaveBeenLastCalledWith(
      expect.objectContaining({ sort: "relevance", page: 1 })
    );

    // Pagination Next button requests page 2
    const nextButton = await screen.findByRole("button", { name: /^Next$/i });
    fireEvent.click(nextButton);
    expect(api.fetchJobs).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 2 })
    );
  });

  it("allows authenticated students to save jobs and view JobDetailPage with Not specified values", async () => {
    vi.mocked(api.fetchCurrentAccount).mockResolvedValue({
      user: {
        id: "u1",
        email: "dev@college.edu.in",
        fullName: "Dev Patel",
        role: "STUDENT",
        isEmailVerified: false,
        onboardingCompleted: true,
        onboardingStep: 4,
        onboardingCompletedAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      },
      profile: null,
      preference: null
    });
    vi.mocked(api.fetchJobByIdentifier).mockResolvedValue(unknownFieldsJob);
    vi.mocked(api.saveJob).mockResolvedValue({
      id: "saved-1",
      jobId: unknownFieldsJob.id,
      saved: true
    });

    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } }
    });

    render(
      <QueryClientProvider client={client}>
        <ToastProvider>
          <AuthProvider>
            <MemoryRouter initialEntries={["/jobs/campus-engineering-trainee"]}>
              <Routes>
                <Route path="/jobs/:identifier" element={<JobDetailPage />} />
              </Routes>
            </MemoryRouter>
          </AuthProvider>
        </ToastProvider>
      </QueryClientProvider>
    );

    expect(
      await screen.findByRole("heading", { name: /Campus Engineering Trainee/i })
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Eligibility & Match Breakdown/i)
    ).toBeInTheDocument();
    // unknownFieldsJob has placeholder example.invalid applyUrl, so link must be blocked
    expect(
      screen.queryByRole("link", { name: /Apply on Official Site/i })
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Application link unavailable/i })
    ).toBeDisabled();
    expect(screen.getAllByText(/Not specified/i).length).toBeGreaterThanOrEqual(6);

    fireEvent.click(screen.getByRole("button", { name: /Save job/i }));
    expect(await screen.findByText(/Saved opportunity/i)).toBeInTheDocument();
    expect(api.saveJob).toHaveBeenCalledWith(unknownFieldsJob.id);
  });
});

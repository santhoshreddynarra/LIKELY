import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  AdminAuditLogSummary,
  AdminFetchRunSummary,
  AdminJobInspectionSummary,
  AdminOverviewStats,
  AdminSourceSummary,
  StudentAccountPayload
} from "@likely/shared";
import { ToastProvider } from "@/components/ui/Toast";
import { AuthProvider } from "@/features/auth/AuthContext";
import { ProtectedRoute } from "@/features/auth/ProtectedRoute";
import * as api from "@/lib/api";
import { AdminDashboardPage } from "@/pages/AdminDashboardPage";

const baseAdminAccount: StudentAccountPayload = {
  user: {
    id: "admin-1",
    email: "ops@likely.in",
    fullName: "Priya Nair",
    role: "ADMIN",
    isEmailVerified: true,
    onboardingCompleted: true,
    onboardingStep: 4,
    onboardingCompletedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  profile: null,
  preference: null
};

const studentAccount: StudentAccountPayload = {
  ...baseAdminAccount,
  user: {
    ...baseAdminAccount.user,
    id: "student-1",
    email: "student@college.edu.in",
    fullName: "Aarav Sharma",
    role: "STUDENT"
  }
};

const mockOverview: AdminOverviewStats = {
  totalJobs: 142,
  activeJobs: 118,
  possiblyClosedJobs: 14,
  expiredJobs: 6,
  archivedJobs: 4,
  jobsDiscoveredToday: 19,
  jobsDiscoveredLast24h: 27,
  duplicateCountTotal: 412,
  duplicateCountToday: 31,
  flaggedForReviewCount: 2,
  sourceHealthCounts: {
    UNKNOWN: 0,
    HEALTHY: 5,
    DEGRADED: 1,
    FAILING: 1
  },
  activeSourcesCount: 6,
  disabledSourcesCount: 1,
  failedRunsLast24h: 2,
  workerStatus: {
    redisStatus: "up",
    redisLatencyMs: 2,
    notificationWorkerRunning: true,
    activeFetchRuns: 1,
    lastFetchAt: "2026-12-18T10:30:00.000Z",
    queues: [
      {
        name: "likely-job-ingestion",
        waiting: 0,
        active: 1,
        completed: 25,
        failed: 1,
        delayed: 0
      },
      {
        name: "likely-notification-dispatch",
        waiting: 2,
        active: 0,
        completed: 60,
        failed: 0,
        delayed: 0
      },
      {
        name: "likely-resume-matching",
        waiting: 0,
        active: 0,
        completed: 14,
        failed: 0,
        delayed: 0
      }
    ]
  },
  notificationStats: {
    totalNotifications: 64,
    last24hNotifications: 18,
    unreadNotifications: 12,
    deliveriesByStatus: {
      PENDING: 1,
      SENT: 48,
      FAILED: 2,
      SKIPPED: 13,
      RATE_LIMITED: 0
    },
    deliveriesByChannel: {
      IN_APP: { sent: 30, failed: 0, pending: 0, skipped: 0 },
      EMAIL: { sent: 18, failed: 1, pending: 1, skipped: 8 },
      TELEGRAM: { sent: 0, failed: 2, pending: 0, skipped: 5 }
    }
  },
  liveIngestionStats: {
    openVerifiedJobs: 84,
    openInternships: 36,
    openFresherJobs: 48,
    countsBySource: {
      linkedin: 10,
      companyCareers: 20,
      wellfound: 4,
      greenhouse: 40,
      workday: 10
    },
    jobsDiscoveredToday: 12,
    expiredOrClosedJobs: 7,
    lastSuccessfulSyncAt: "2026-12-18T09:00:00.000Z",
    sourceErrors: [
      {
        sourceId: "src-1",
        sourceName: "Razorpay Careers (Greenhouse)",
        sourceSlug: "razorpay-greenhouse",
        adapterType: "greenhouse",
        healthStatus: "DEGRADED",
        consecutiveFailures: 1,
        lastErrorMessage: "Upstream 429 rate limit",
        lastFetchedAt: "2026-12-18T10:30:00.000Z",
        lastSuccessAt: "2026-12-18T09:00:00.000Z"
      }
    ]
  }
};

const mockSources: AdminSourceSummary[] = [
  {
    id: "src-1",
    name: "Razorpay Careers (Greenhouse)",
    slug: "razorpay-greenhouse",
    sourceType: "ATS_FEED",
    adapterType: "greenhouse",
    baseUrl: "https://boards-api.greenhouse.io/v1/boards/razorpaysoftware",
    isActive: true,
    healthStatus: "DEGRADED",
    consecutiveFailures: 1,
    lastFetchedAt: "2026-12-18T10:30:00.000Z",
    lastSuccessAt: "2026-12-18T09:00:00.000Z",
    lastErrorMessage: "Upstream 429 rate limit",
    rateLimitMs: 1200,
    respectRobotsTxt: true,
    safeConfig: {
      board_token: "razorpaysoftware",
      india_only: true,
      apiKey: "[REDACTED]"
    },
    activeJobCount: 24,
    totalJobCount: 28,
    failedRunsCount: 1,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-18T10:30:00.000Z"
  }
];

const mockFailedRuns: AdminFetchRunSummary[] = [
  {
    id: "run-fail-1",
    sourceId: "src-1",
    sourceSlug: "razorpay-greenhouse",
    sourceName: "Razorpay Careers (Greenhouse)",
    status: "FAILED",
    startedAt: "2026-12-18T10:30:00.000Z",
    finishedAt: "2026-12-18T10:30:02.000Z",
    durationMs: 2000,
    itemsFound: 0,
    itemsCreated: 0,
    itemsUpdated: 0,
    itemsMarkedClosed: 0,
    itemsSkipped: 0,
    errorMessage: "HTTP 429 rate limited by board API",
    metadata: { adapter: "greenhouse", authHeader: "[REDACTED]" }
  }
];

const mockJob: AdminJobInspectionSummary = {
  id: "job-inspect-1",
  title: "Backend Software Intern",
  slug: "backend-software-intern",
  status: "ACTIVE",
  opportunityType: "INTERNSHIP",
  workMode: "HYBRID",
  location: "Bengaluru, Karnataka",
  isIndiaRemote: false,
  canonicalUrl: "https://boards.greenhouse.io/razorpay/jobs/999",
  applyUrl: "https://boards.greenhouse.io/razorpay/jobs/999#app",
  externalId: "999",
  contentHash: "sha256-abc123",
  minCgpa: 7.5,
  maxActiveBacklogs: 0,
  eligibleBranches: ["CSE", "IT"],
  eligibleDegrees: ["B.Tech"],
  eligibleGradYears: [2027],
  stipendMin: 50000,
  stipendMax: 60000,
  ctcMinLpa: null,
  ctcMaxLpa: null,
  description: "Build TypeScript services.",
  eligibilityNotes: "2027 batch B.Tech students.",
  needsReview: false,
  reviewReason: null,
  flaggedAt: null,
  lastSeenAt: "2026-12-18T10:30:00.000Z",
  missingRunCount: 0,
  postedAt: "2026-12-18T08:00:00.000Z",
  createdAt: "2026-12-18T08:00:00.000Z",
  updatedAt: "2026-12-18T10:30:00.000Z",
  companyName: "Razorpay",
  sourceId: "src-1",
  sourceSlug: "razorpay-greenhouse",
  sourceName: "Razorpay Careers (Greenhouse)",
  skills: [{ name: "TypeScript", normalizedName: "typescript", isRequired: true }]
};

const mockAuditLogs: AdminAuditLogSummary[] = [
  {
    id: "audit-1",
    adminUserId: "admin-1",
    adminName: "Priya Nair",
    adminEmail: "ops@likely.in",
    action: "SOURCE_DISABLED",
    targetType: "JobSource",
    targetId: "src-1",
    summary: 'Disabled source "Razorpay Careers (Greenhouse)".',
    previousState: { isActive: true },
    newState: { isActive: false },
    metadata: null,
    createdAt: "2026-12-18T11:00:00.000Z"
  }
];

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ...actual,
    fetchCurrentAccount: vi.fn(),
    fetchNotifications: vi.fn(),
    fetchAdminOverview: vi.fn(),
    fetchAdminSources: vi.fn(),
    updateAdminSource: vi.fn(),
    retryAdminSource: vi.fn(),
    fetchAdminFetchRuns: vi.fn(),
    fetchAdminJobs: vi.fn(),
    fetchAdminJobById: vi.fn(),
    reviewAdminJob: vi.fn(),
    fetchAdminAuditLogs: vi.fn()
  };
});

function renderAdminApp() {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false }
    }
  });

  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <AuthProvider>
          <MemoryRouter initialEntries={["/admin"]}>
            <Routes>
              <Route
                path="/admin"
                element={
                  <ProtectedRoute requireAdmin>
                    <AdminDashboardPage />
                  </ProtectedRoute>
                }
              />
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}

describe("Phase 9 AdminDashboardPage & ProtectedRoute RBAC", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.fetchNotifications).mockResolvedValue({
      success: true,
      data: { notifications: [], unreadCount: 0 },
      meta: { page: 1, limit: 5, total: 0, totalPages: 1 }
    });
    vi.mocked(api.fetchAdminOverview).mockResolvedValue(mockOverview);
    vi.mocked(api.fetchAdminSources).mockResolvedValue(mockSources);
    vi.mocked(api.updateAdminSource).mockResolvedValue({
      ...mockSources[0]!,
      isActive: false
    });
    vi.mocked(api.retryAdminSource).mockResolvedValue({
      source: mockSources[0]!,
      mode: "queued",
      message: 'Queued manual retry for source "Razorpay Careers (Greenhouse)".',
      fetchRun: null
    });
    vi.mocked(api.fetchAdminFetchRuns).mockResolvedValue(mockFailedRuns);
    vi.mocked(api.fetchAdminJobs).mockResolvedValue({
      items: [mockJob],
      meta: { page: 1, limit: 15, total: 1, totalPages: 1 }
    });
    vi.mocked(api.fetchAdminJobById).mockResolvedValue(mockJob);
    vi.mocked(api.reviewAdminJob).mockResolvedValue({
      ...mockJob,
      needsReview: true,
      status: "POSSIBLY_CLOSED",
      reviewReason: "Apply link broken"
    });
    vi.mocked(api.fetchAdminAuditLogs).mockResolvedValue({
      items: mockAuditLogs,
      meta: { page: 1, limit: 25, total: 1, totalPages: 1 }
    });
  });

  it("blocks STUDENT users with Admin access required and never loads admin overview", async () => {
    vi.mocked(api.fetchCurrentAccount).mockResolvedValue(studentAccount);

    renderAdminApp();

    expect(
      await screen.findByRole("heading", { name: "Admin access required" })
    ).toBeInTheDocument();
    expect(api.fetchAdminOverview).not.toHaveBeenCalled();
  });

  it("renders operational metrics, source actions, failed logs, job inspection review, and audit logs for ADMIN", async () => {
    vi.mocked(api.fetchCurrentAccount).mockResolvedValue(baseAdminAccount);

    renderAdminApp();

    expect(
      await screen.findByRole("heading", {
        name: "Admin Operations & Monitoring"
      })
    ).toBeInTheDocument();

    // Navbar displays Admin link for ADMIN users
    expect(screen.getByRole("link", { name: "Admin" })).toBeInTheDocument();

    // KPI & worker/notification metrics (await async overview query resolution)
    expect(await screen.findByText("142")).toBeInTheDocument();
    expect(screen.getByText("118")).toBeInTheDocument();
    expect(screen.getByText("412")).toBeInTheDocument();
    expect(screen.getByText("likely-job-ingestion")).toBeInTheDocument();
    expect(screen.getByText("Redis: up")).toBeInTheDocument();
    expect(screen.getByText("Sent: 18")).toBeInTheDocument();

    // Live ingestion statistics panel renders DB-backed metrics & breakdown
    expect(screen.getByText("Live Ingestion Statistics")).toBeInTheDocument();
    expect(screen.getByText("84")).toBeInTheDocument();
    expect(screen.getByText("36")).toBeInTheDocument();
    expect(screen.getByText("48")).toBeInTheDocument();

    // Sanitized source row + Enable/Disable + Retry buttons
    expect(
      await screen.findByText("Razorpay Careers (Greenhouse)")
    ).toBeInTheDocument();
    expect(screen.getByText(/\[REDACTED\]/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Retry source" }));
    await waitFor(() => {
      expect(api.retryAdminSource).toHaveBeenCalledWith("src-1");
    });

    fireEvent.click(screen.getByRole("button", { name: "Disable" }));
    await waitFor(() => {
      expect(api.updateAdminSource).toHaveBeenCalledWith("src-1", {
        isActive: false
      });
    });

    // Switch to Fetch Logs tab
    fireEvent.click(screen.getByRole("tab", { name: "Fetch Logs" }));
    expect(
      await screen.findByText("HTTP 429 rate limited by board API")
    ).toBeInTheDocument();

    // Switch to Job Inspector tab, open modal & flag job
    fireEvent.click(screen.getByRole("tab", { name: "Job Inspector" }));
    expect(
      await screen.findByText("Backend Software Intern")
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Inspect & review" }));
    expect(
      await screen.findByText("https://boards.greenhouse.io/razorpay/jobs/999")
    ).toBeInTheDocument();

    fireEvent.change(
      screen.getByPlaceholderText(
        "e.g. Broken apply URL or duplicate posting"
      ),
      { target: { value: "Apply link broken" } }
    );
    fireEvent.change(screen.getByLabelText("Review next job status"), {
      target: { value: "POSSIBLY_CLOSED" }
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Save Review Flag" })
    );

    await waitFor(() => {
      expect(api.reviewAdminJob).toHaveBeenCalledWith("job-inspect-1", {
        needsReview: true,
        reviewReason: "Apply link broken",
        nextStatus: "POSSIBLY_CLOSED"
      });
    });

    // Switch to Audit Logs tab
    fireEvent.click(screen.getByRole("tab", { name: "Audit Logs" }));
    expect(await screen.findByText("SOURCE_DISABLED")).toBeInTheDocument();
    expect(
      screen.getByText('Disabled source "Razorpay Careers (Greenhouse)".')
    ).toBeInTheDocument();
  });
});

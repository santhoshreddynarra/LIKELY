import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { StudentAccountPayload } from "@likely/shared";
import { ToastProvider } from "@/components/ui/Toast";
import { AuthProvider } from "@/features/auth/AuthContext";
import { ProtectedRoute } from "@/features/auth/ProtectedRoute";
import * as api from "@/lib/api";
import { DashboardPage } from "@/pages/DashboardPage";
import { OnboardingPage } from "@/pages/OnboardingPage";

const baseAccount: StudentAccountPayload = {
  user: {
    id: "u-onboard",
    email: "kavya@college.edu.in",
    fullName: "Kavya Iyer",
    role: "STUDENT",
    isEmailVerified: false,
    onboardingCompleted: false,
    onboardingStep: 1,
    onboardingCompletedAt: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  profile: {
    id: "p1",
    userId: "u-onboard",
    collegeName: null,
    degree: null,
    branch: null,
    graduationYear: null,
    cgpa: null,
    activeBacklogs: 0,
    city: null,
    state: null,
    phone: null,
    skills: [],
    linkedinUrl: null,
    githubUrl: null,
    portfolioUrl: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  preference: {
    id: "pref1",
    userId: "u-onboard",
    preferredRoles: [],
    preferredTypes: [],
    preferredWorkModes: [],
    preferredLocations: [],
    minStipendInr: null,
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

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ...actual,
    fetchCurrentAccount: vi.fn(),
    updateStudentProfile: vi.fn(),
    fetchJobs: vi.fn().mockResolvedValue({
      success: true,
      data: [],
      meta: { page: 1, limit: 4, total: 0, totalPages: 1 }
    }),
    fetchSavedJobs: vi.fn().mockResolvedValue([]),
    fetchResumes: vi.fn().mockResolvedValue([]),
    fetchNotifications: vi.fn().mockResolvedValue({
      success: true,
      data: { notifications: [], unreadCount: 0 },
      meta: { page: 1, limit: 5, total: 0, totalPages: 1 }
    }),
    fetchRecommendedMatches: vi.fn().mockResolvedValue({
      success: true,
      data: {
        jobs: [],
        summary: {
          totalActiveJobs: 0,
          eligibleCount: 0,
          possiblyEligibleCount: 0,
          ineligibleCount: 0,
          unknownCount: 0,
          cacheHits: 0,
          recalculated: 0,
          primaryResumeId: null,
          primaryResumeTitle: null
        }
      },
      meta: { page: 1, limit: 4, total: 0, totalPages: 1 }
    })
  };
});

describe("Onboarding wizard, protected routes, and dashboard", () => {
  it("redirects unauthenticated visitors from /dashboard to /login", async () => {
    vi.mocked(api.fetchCurrentAccount).mockRejectedValueOnce(
      new Error("Unauthorized")
    );

    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } }
    });

    render(
      <QueryClientProvider client={client}>
        <ToastProvider>
          <AuthProvider>
            <MemoryRouter initialEntries={["/dashboard"]}>
              <Routes>
                <Route path="/login" element={<div>Login Gate</div>} />
                <Route
                  path="/dashboard"
                  element={
                    <ProtectedRoute requireOnboardingComplete>
                      <DashboardPage />
                    </ProtectedRoute>
                  }
                />
              </Routes>
            </MemoryRouter>
          </AuthProvider>
        </ToastProvider>
      </QueryClientProvider>
    );

    expect(await screen.findByText(/Login Gate/i)).toBeInTheDocument();
  });

  it("walks through onboarding steps with progress bar, allows skipping, and loads dashboard", async () => {
    vi.mocked(api.fetchCurrentAccount).mockResolvedValue(baseAccount);

    vi.mocked(api.updateStudentProfile)
      .mockResolvedValueOnce({
        ...baseAccount,
        user: { ...baseAccount.user, onboardingStep: 2 },
        profile: {
          ...baseAccount.profile!,
          collegeName: "NIT Trichy",
          degree: "B.Tech",
          branch: "CSE",
          graduationYear: 2027
        }
      })
      .mockResolvedValueOnce({
        ...baseAccount,
        user: { ...baseAccount.user, onboardingStep: 3 }
      })
      .mockResolvedValueOnce({
        ...baseAccount,
        user: { ...baseAccount.user, onboardingStep: 4 },
        profile: {
          ...baseAccount.profile!,
          collegeName: "NIT Trichy",
          degree: "B.Tech",
          branch: "CSE",
          graduationYear: 2027,
          skills: ["TypeScript"]
        }
      })
      .mockResolvedValueOnce({
        ...baseAccount,
        user: {
          ...baseAccount.user,
          onboardingStep: 4,
          onboardingCompleted: true,
          onboardingCompletedAt: new Date().toISOString()
        },
        profile: {
          ...baseAccount.profile!,
          collegeName: "NIT Trichy",
          degree: "B.Tech",
          branch: "CSE",
          graduationYear: 2027,
          skills: ["TypeScript"]
        }
      });

    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } }
    });

    render(
      <QueryClientProvider client={client}>
        <ToastProvider>
          <AuthProvider>
            <MemoryRouter initialEntries={["/onboarding"]}>
              <Routes>
                <Route
                  path="/onboarding"
                  element={
                    <ProtectedRoute>
                      <OnboardingPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard"
                  element={
                    <ProtectedRoute requireOnboardingComplete>
                      <DashboardPage />
                    </ProtectedRoute>
                  }
                />
              </Routes>
            </MemoryRouter>
          </AuthProvider>
        </ToastProvider>
      </QueryClientProvider>
    );

    expect(await screen.findByText(/Step 1 of 4/i)).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      "25"
    );

    // Step 1 validation before entering college name
    fireEvent.click(screen.getByRole("button", { name: /Save & Continue/i }));
    expect(
      screen.getByText(/Enter your college\/university name/i)
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/College \/ University/i), {
      target: { value: "NIT Trichy" }
    });
    fireEvent.click(screen.getByRole("button", { name: /Save & Continue/i }));

    // Step 2: skip optional preferences step
    expect(await screen.findByText(/Step 2 of 4/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Skip for now/i }));

    // Step 3: pick a skill suggestion & continue
    expect(await screen.findByText(/Step 3 of 4/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /\+ TypeScript/i }));
    fireEvent.click(screen.getByRole("button", { name: /Save & Continue/i }));

    // Step 4: complete onboarding
    expect(await screen.findByText(/Step 4 of 4/i)).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: /Complete Onboarding/i })
    );

    expect(await screen.findByText(/Welcome back, Kavya/i)).toBeInTheDocument();
    expect(screen.getByText(/Profile Completeness/i)).toBeInTheDocument();
    expect(screen.getByText(/NIT Trichy/i)).toBeInTheDocument();
  });
});

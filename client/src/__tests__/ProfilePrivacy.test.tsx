import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { StudentAccountPayload } from "@likely/shared";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";
import { ToastProvider } from "@/components/ui/Toast";
import { AuthProvider } from "@/features/auth/AuthContext";
import * as api from "@/lib/api";
import { ProfilePage } from "@/pages/ProfilePage";

const mockAccount: StudentAccountPayload = {
  user: {
    id: "u-priv-1",
    email: "privacy@college.edu.in",
    fullName: "Ananya Iyer",
    role: "STUDENT",
    isEmailVerified: true,
    onboardingCompleted: true,
    onboardingStep: 4,
    onboardingCompletedAt: new Date().toISOString(),
    privacyPolicyVersion: "2026-12-18",
    privacyConsentAt: new Date().toISOString(),
    termsAcceptedAt: new Date().toISOString(),
    aiProcessingConsent: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  profile: {
    id: "p1",
    userId: "u-priv-1",
    collegeName: "NIT Trichy",
    degree: "B.Tech",
    branch: "CSE",
    graduationYear: 2027,
    cgpa: 8.8,
    activeBacklogs: 0,
    city: "Bengaluru",
    state: "Karnataka",
    phone: null,
    skills: ["TypeScript"],
    linkedinUrl: null,
    githubUrl: null,
    portfolioUrl: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  preference: null
};

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ...actual,
    fetchCurrentAccount: vi.fn(),
    fetchNotifications: vi.fn(),
    updatePrivacyConsent: vi.fn(),
    exportAccountData: vi.fn(),
    deleteAccount: vi.fn()
  };
});

function renderProfile() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <AuthProvider>
          <MemoryRouter initialEntries={["/profile"]}>
            <Routes>
              <Route path="/" element={<div>Landing Home Target</div>} />
              <Route path="/profile" element={<ProfilePage />} />
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}

describe("Phase 10 Privacy Controls, Data Export, Account Deletion & ErrorBoundary", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.fetchCurrentAccount).mockResolvedValue(mockAccount);
    vi.mocked(api.fetchNotifications).mockResolvedValue({
      success: true,
      data: { notifications: [], unreadCount: 0 },
      meta: { page: 1, limit: 5, total: 0, totalPages: 1 }
    });
    vi.mocked(api.updatePrivacyConsent).mockResolvedValue({
      privacyPolicyVersion: "2026-12-18",
      privacyConsentAt: new Date().toISOString(),
      termsAcceptedAt: new Date().toISOString(),
      aiProcessingConsent: false,
      emailAlertsEnabled: true,
      realtimeAlertsEnabled: true,
      telegramAlertsEnabled: false
    });
    vi.mocked(api.exportAccountData).mockResolvedValue({
      exportedAt: new Date().toISOString(),
      user: mockAccount.user,
      profile: mockAccount.profile,
      preference: null,
      resumes: [],
      savedJobsCount: 0,
      savedJobs: [],
      savedSearches: [],
      applications: [],
      notificationsCount: 0
    });
    vi.mocked(api.deleteAccount).mockResolvedValue({
      deleted: true,
      deletedResumeObjects: 1
    });
  });

  it("allows toggling AI consent, exporting account data, and permanently deleting account", async () => {
    const createObjectUrlMock = vi.fn().mockReturnValue("blob:likely-export");
    const revokeObjectUrlMock = vi.fn();
    Object.defineProperty(URL, "createObjectURL", {
      value: createObjectUrlMock,
      configurable: true
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      value: revokeObjectUrlMock,
      configurable: true
    });

    renderProfile();

    expect(
      await screen.findByText("Privacy, Consent & Account Data")
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: /Matching enabled \(Pause\)/i })
    );
    await waitFor(() => {
      expect(api.updatePrivacyConsent).toHaveBeenCalledWith({
        aiProcessingConsent: false,
        acceptLatestPolicy: true
      });
    });

    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    fireEvent.click(screen.getByRole("button", { name: /Export my data/i }));
    await waitFor(() => {
      expect(api.exportAccountData).toHaveBeenCalled();
    });
    expect(clickSpy).toHaveBeenCalled();
    clickSpy.mockRestore();

    fireEvent.click(screen.getByRole("button", { name: /Delete account/i }));
    expect(
      await screen.findByText("Confirm permanent account deletion")
    ).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText("DELETE"), {
      target: { value: "DELETE" }
    });
    fireEvent.change(screen.getByPlaceholderText("Enter account password"), {
      target: { value: "Secret123" }
    });

    fireEvent.click(
      screen.getByRole("button", { name: "Permanently Delete Account" })
    );

    await waitFor(() => {
      expect(api.deleteAccount).toHaveBeenCalledWith({
        confirmationText: "DELETE",
        password: "Secret123"
      });
    });
    expect(await screen.findByText("Landing Home Target")).toBeInTheDocument();
  });

  it("renders ErrorBoundary fallback when a descendant throws", () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    function BrokenChild(): never {
      throw new Error("Simulated render crash");
    }

    render(
      <ErrorBoundary>
        <BrokenChild />
      </ErrorBoundary>
    );

    expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong");
    expect(screen.getByRole("alert")).toHaveTextContent("Simulated render crash");
    consoleSpy.mockRestore();
  });
});

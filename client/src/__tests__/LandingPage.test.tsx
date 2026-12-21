import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui/Toast";
import { AuthProvider } from "@/features/auth/AuthContext";
import * as api from "@/lib/api";
import { LandingPage } from "@/pages/LandingPage";

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ...actual,
    fetchCurrentAccount: vi.fn().mockRejectedValue(new Error("Unauthenticated")),
    fetchJobs: vi.fn().mockResolvedValue({
      success: true,
      data: [],
      meta: { page: 1, limit: 8, total: 0, totalPages: 1 }
    }),
    fetchHealthStatus: vi.fn()
  };
});

function renderLanding() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  });

  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <AuthProvider>
          <MemoryRouter>
            <LandingPage />
          </MemoryRouter>
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}

describe("LandingPage", () => {
  it("renders Likely brand tagline and hides job cards, filters, and counts from unauthenticated users", () => {
    renderLanding();

    expect(
      screen.getByRole("heading", { name: /Your next opportunity, found\./i })
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Sign in to access verified internships and fresher roles/i)
    ).toBeInTheDocument();
    expect(
      screen.queryByLabelText(/Filter preview opportunities/i)
    ).not.toBeInTheDocument();
    expect(api.fetchJobs).not.toHaveBeenCalled();
  });

  it("shows preview filters and empty state for authenticated users when no matches exist", async () => {
    vi.mocked(api.fetchCurrentAccount).mockResolvedValueOnce({
      user: {
        id: "u1",
        email: "student@college.edu.in",
        fullName: "Test Student",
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

    renderLanding();

    const searchInput = await screen.findByLabelText(/Filter preview opportunities/i);
    fireEvent.change(searchInput, { target: { value: "zzzz-no-such-role" } });

    expect(
      await screen.findByText(/No preview roles match those filters/i)
    ).toBeInTheDocument();
  });
});

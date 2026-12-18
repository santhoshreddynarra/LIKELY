import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui/Toast";
import { AuthProvider } from "@/features/auth/AuthContext";
import * as api from "@/lib/api";
import { LoginPage } from "@/pages/LoginPage";
import { RegisterPage } from "@/pages/RegisterPage";

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ...actual,
    fetchCurrentAccount: vi.fn().mockRejectedValue(new Error("Unauthenticated")),
    registerAccount: vi.fn(),
    loginAccount: vi.fn()
  };
});

function renderWithRouter(initialEntry: string) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  });

  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <AuthProvider>
          <MemoryRouter initialEntries={[initialEntry]}>
            <Routes>
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/onboarding" element={<div>Onboarding Target</div>} />
              <Route path="/dashboard" element={<div>Dashboard Target</div>} />
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}

describe("Auth pages", () => {
  it("validates register form client-side and submits valid registration to /onboarding", async () => {
    vi.mocked(api.registerAccount).mockResolvedValueOnce({
      user: {
        id: "u1",
        email: "rohan@college.edu.in",
        fullName: "Rohan Kulkarni",
        role: "STUDENT",
        isEmailVerified: false,
        onboardingCompleted: false,
        onboardingStep: 1,
        onboardingCompletedAt: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      },
      profile: null,
      preference: null
    });

    renderWithRouter("/register");

    fireEvent.click(
      screen.getByRole("button", { name: /Create account & continue/i })
    );

    expect(
      screen.getByText(/Please enter your full name/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Please enter a valid email address/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Please accept the Privacy Policy/i)
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Full name/i), {
      target: { value: "Rohan Kulkarni" }
    });
    fireEvent.change(screen.getByLabelText(/Email address/i), {
      target: { value: "rohan@college.edu.in" }
    });
    fireEvent.change(screen.getByLabelText(/^Password$/i), {
      target: { value: "Pass1234" }
    });
    fireEvent.change(screen.getByLabelText(/Confirm password/i), {
      target: { value: "Pass1234" }
    });
    fireEvent.click(
      screen.getByRole("checkbox", {
        name: /I accept Likely's Privacy Policy and Terms of Service/i
      })
    );

    fireEvent.click(
      screen.getByRole("button", { name: /Create account & continue/i })
    );

    expect(await screen.findByText(/Onboarding Target/i)).toBeInTheDocument();
    expect(api.registerAccount).toHaveBeenCalledWith({
      fullName: "Rohan Kulkarni",
      email: "rohan@college.edu.in",
      password: "Pass1234",
      privacyConsentAccepted: true,
      aiProcessingConsent: true
    });
  });

  it("validates login form and redirects onboarded students to /dashboard", async () => {
    vi.mocked(api.loginAccount).mockResolvedValueOnce({
      user: {
        id: "u2",
        email: "meera@college.edu.in",
        fullName: "Meera Nair",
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

    renderWithRouter("/login");

    fireEvent.click(screen.getByRole("button", { name: /^Sign in$/i }));
    expect(
      screen.getByText(/Please enter a valid email address/i)
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Email address/i), {
      target: { value: "meera@college.edu.in" }
    });
    fireEvent.change(screen.getByLabelText(/^Password$/i), {
      target: { value: "Secret123" }
    });

    fireEvent.click(screen.getByRole("button", { name: /^Sign in$/i }));

    expect(await screen.findByText(/Dashboard Target/i)).toBeInTheDocument();
  });
});

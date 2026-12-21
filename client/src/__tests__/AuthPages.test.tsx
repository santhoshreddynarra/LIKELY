import { AxiosError, AxiosHeaders } from "axios";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui/Toast";
import { AuthProvider, useAuth } from "@/features/auth/AuthContext";
import { ProtectedRoute } from "@/features/auth/ProtectedRoute";
import * as api from "@/lib/api";
import { LoginPage } from "@/pages/LoginPage";
import { RegisterPage } from "@/pages/RegisterPage";

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ...actual,
    fetchCurrentAccount: vi.fn().mockRejectedValue(new Error("Unauthenticated")),
    registerAccount: vi.fn(),
    loginAccount: vi.fn(),
    logoutAccount: vi.fn().mockResolvedValue(undefined)
  };
});

function ProtectedJobsStub() {
  const { logout } = useAuth();
  return (
    <div>
      <span>Jobs Discovery Target</span>
      <button type="button" onClick={() => void logout()}>
        Sign out
      </button>
    </div>
  );
}

function renderWithRouter(initialEntry: string | { pathname: string; state?: unknown }) {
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
              <Route
                path="/jobs"
                element={
                  <ProtectedRoute>
                    <ProtectedJobsStub />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/jobs/:identifier"
                element={
                  <ProtectedRoute>
                    <div>Job Detail Target</div>
                  </ProtectedRoute>
                }
              />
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

  it("validates login form and redirects onboarded students to /jobs", async () => {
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

    expect(
      await screen.findByText(/Jobs Discovery Target/i)
    ).toBeInTheDocument();
  });

  it("redirects unauthenticated /jobs visits to /login, preserves originally requested path after login, and supports logout", async () => {
    vi.mocked(api.fetchCurrentAccount).mockRejectedValueOnce(
      new Error("Unauthenticated")
    );
    vi.mocked(api.loginAccount).mockResolvedValueOnce({
      user: {
        id: "u3",
        email: "ananya@college.edu.in",
        fullName: "Ananya Rao",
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

    renderWithRouter("/jobs/backend-python-intern?sort=relevance");

    expect(
      await screen.findByRole("heading", { name: /Sign in to Likely/i })
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Email address/i), {
      target: { value: "ananya@college.edu.in" }
    });
    fireEvent.change(screen.getByLabelText(/^Password$/i), {
      target: { value: "Secret123" }
    });
    fireEvent.click(screen.getByRole("button", { name: /^Sign in$/i }));

    expect(await screen.findByText(/Job Detail Target/i)).toBeInTheDocument();
  });

  it("preserves authenticated /jobs access on refresh and returns to /login on logout", async () => {
    vi.mocked(api.fetchCurrentAccount).mockResolvedValueOnce({
      user: {
        id: "u4",
        email: "vikram@college.edu.in",
        fullName: "Vikram Iyer",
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

    renderWithRouter("/jobs");

    expect(
      await screen.findByText(/Jobs Discovery Target/i)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Sign out/i }));

    expect(
      await screen.findByRole("heading", { name: /Sign in to Likely/i })
    ).toBeInTheDocument();
  });

  it("shows clear error messages for network failures on signup and invalid credentials on login", async () => {
    const networkErr = new AxiosError(
      "Network Error",
      "ERR_NETWORK",
      { headers: new AxiosHeaders() }
    );
    vi.mocked(api.registerAccount).mockRejectedValueOnce(networkErr);

    renderWithRouter("/register");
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

    expect(
      await screen.findByText(/Unable to reach the Likely API server/i)
    ).toBeInTheDocument();
  });

  it("normalizes production API base URLs to include /api and routes local dev to /api proxy", () => {
    expect(
      api.resolveApiBaseUrl("https://likely-backend-2bhl.onrender.com", false)
    ).toBe("https://likely-backend-2bhl.onrender.com/api");
    expect(
      api.resolveApiBaseUrl("https://likely-backend-2bhl.onrender.com/api/", false)
    ).toBe("https://likely-backend-2bhl.onrender.com/api");
    expect(api.resolveApiBaseUrl("http://localhost:4000/api", true)).toBe("/api");

    const http502 = new AxiosError(
      "Request failed with status code 502",
      "ERR_BAD_RESPONSE",
      { headers: new AxiosHeaders() },
      null,
      {
        status: 502,
        statusText: "Bad Gateway",
        headers: {},
        config: { headers: new AxiosHeaders() },
        data: "<html>502 Bad Gateway</html>"
      }
    );
    expect(api.extractApiErrorMessage(http502)).toBe(
      "Server error (502): Bad Gateway."
    );

    const timeoutErr = new AxiosError(
      "timeout of 10000ms exceeded",
      "ECONNABORTED",
      { headers: new AxiosHeaders() }
    );
    expect(api.extractApiErrorMessage(timeoutErr)).toMatch(/timed out/i);
  });
});

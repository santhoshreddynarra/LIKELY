import type { ReactNode } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { LoadingState } from "@/components/ui/LoadingState";
import { useAuth } from "./AuthContext";

interface ProtectedRouteProps {
  children: ReactNode;
  requireOnboardingComplete?: boolean;
  requireAdmin?: boolean;
}

export function ProtectedRoute({
  children,
  requireOnboardingComplete = false,
  requireAdmin = false
}: ProtectedRouteProps) {
  const { isLoading, isAuthenticated, user } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas px-4">
        <LoadingState label="Verifying your Likely session..." />
      </div>
    );
  }

  if (!isAuthenticated || !user) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    );
  }

  if (requireAdmin && user.role !== "ADMIN") {
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-border bg-surface p-6 shadow-xs text-center">
          <h1 className="font-display text-lg font-semibold text-ink">
            Admin access required
          </h1>
          <p className="mt-2 text-sm text-ink-secondary">
            Only authorized Likely administrators can access platform monitoring,
            source operations, and audit logs.
          </p>
          <Link
            to="/dashboard"
            className="mt-5 inline-flex items-center justify-center rounded-xl bg-ink px-4 py-2 text-sm font-medium text-white hover:bg-ink/90 transition-colors"
          >
            Back to dashboard
          </Link>
        </div>
      </div>
    );
  }

  if (requireOnboardingComplete && !user.onboardingCompleted) {
    return <Navigate to="/onboarding" replace />;
  }

  return <>{children}</>;
}

export function PublicOnlyRoute({ children }: { children: ReactNode }) {
  const { isLoading, isAuthenticated, user } = useAuth();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas px-4">
        <LoadingState label="Checking your session..." />
      </div>
    );
  }

  if (isAuthenticated && user) {
    return (
      <Navigate
        to={user.onboardingCompleted ? "/jobs" : "/onboarding"}
        replace
      />
    );
  }

  return <>{children}</>;
}

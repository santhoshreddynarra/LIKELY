import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { LoadingState } from "@/components/ui/LoadingState";
import { useAuth } from "./AuthContext";

interface ProtectedRouteProps {
  children: ReactNode;
  requireOnboardingComplete?: boolean;
}

export function ProtectedRoute({
  children,
  requireOnboardingComplete = false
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
        state={{ from: location.pathname }}
      />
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
        to={user.onboardingCompleted ? "/dashboard" : "/onboarding"}
        replace
      />
    );
  }

  return <>{children}</>;
}

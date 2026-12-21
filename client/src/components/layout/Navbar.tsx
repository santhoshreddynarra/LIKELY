import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Bell, LogOut, Menu, User, X } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { LikelyWordmark } from "@/components/brand/LikelyWordmark";
import { Button } from "@/components/ui/Button";
import { useOptionalAuth } from "@/features/auth/AuthContext";
import { fetchNotifications } from "@/lib/api";

interface NavbarProps {
  onOpenMobileSidebar?: () => void;
  showSidebarTrigger?: boolean;
}

export function Navbar({
  onOpenMobileSidebar,
  showSidebarTrigger = false
}: NavbarProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const auth = useOptionalAuth();

  const isWorkspace = location.pathname.startsWith("/workspace");
  const isJobs = location.pathname.startsWith("/jobs");
  const isDashboard = location.pathname.startsWith("/dashboard");
  const isResumes = location.pathname.startsWith("/resumes");
  const isAlerts = location.pathname.startsWith("/alerts");
  const isApplications = location.pathname.startsWith("/applications");
  const isAdmin = location.pathname.startsWith("/admin");
  const isAuthenticated = Boolean(auth?.isAuthenticated && auth.user);

  const notificationsQuery = useQuery({
    queryKey: ["notifications", "summary"],
    queryFn: () => fetchNotifications({ limit: 5 }),
    enabled: isAuthenticated
  });
  const unreadCount = notificationsQuery.data?.data?.unreadCount ?? 0;

  const handleLogout = async () => {
    if (!auth) return;
    await auth.logout();
    setMobileMenuOpen(false);
    navigate("/login", { replace: true });
  };

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-canvas/95 backdrop-blur-xs">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-3">
          {showSidebarTrigger && onOpenMobileSidebar ? (
            <button
              type="button"
              onClick={onOpenMobileSidebar}
              aria-label="Open navigation sidebar"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-surface text-ink md:hidden cursor-pointer"
            >
              <Menu className="h-4 w-4" />
            </button>
          ) : null}

          <Link to="/" className="focus-visible:rounded-lg">
            <LikelyWordmark size="md" />
          </Link>
        </div>

        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-7 text-sm font-medium text-ink-secondary md:flex"
        >
          <a href="/#how-it-works" className="hover:text-ink transition-colors">
            How it works
          </a>
          <a href="/#features" className="hover:text-ink transition-colors">
            Features
          </a>
          <a href="/#preview" className="hover:text-ink transition-colors">
            Discovery preview
          </a>
          {isAuthenticated ? (
            <>
              <Link
                to="/jobs"
                className={
                  isJobs
                    ? "text-accent font-semibold"
                    : "hover:text-ink transition-colors"
                }
              >
                Jobs
              </Link>
              <Link
                to="/workspace"
                className={
                  isWorkspace
                    ? "text-accent font-semibold"
                    : "hover:text-ink transition-colors"
                }
              >
                Workspace
              </Link>
              <Link
                to="/dashboard"
                className={
                  isDashboard
                    ? "text-accent font-semibold"
                    : "hover:text-ink transition-colors"
                }
              >
                Dashboard
              </Link>
              <Link
                to="/resumes"
                className={
                  isResumes
                    ? "text-accent font-semibold"
                    : "hover:text-ink transition-colors"
                }
              >
                Resumes
              </Link>
              <Link
                to="/alerts"
                className={
                  isAlerts
                    ? "text-accent font-semibold"
                    : "hover:text-ink transition-colors"
                }
              >
                Alerts
              </Link>
              <Link
                to="/applications"
                className={
                  isApplications
                    ? "text-accent font-semibold"
                    : "hover:text-ink transition-colors"
                }
              >
                Applications
              </Link>
              {auth?.user?.role === "ADMIN" ? (
                <Link
                  to="/admin"
                  className={
                    isAdmin
                      ? "text-accent font-semibold"
                      : "hover:text-ink transition-colors"
                  }
                >
                  Admin
                </Link>
              ) : null}
            </>
          ) : null}
        </nav>

        <div className="hidden items-center gap-2.5 md:flex">
          {isAuthenticated && auth?.user ? (
            <>
              <Link
                to="/alerts"
                aria-label="Open notifications and alerts"
                className="relative inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border-strong bg-surface text-ink hover:bg-surface-muted transition-colors"
              >
                <Bell className="h-3.5 w-3.5" />
                {unreadCount > 0 ? (
                  <span className="absolute -top-1.5 -right-1.5 inline-flex min-w-4 items-center justify-center rounded-full bg-accent px-1 font-mono text-[10px] font-bold text-white">
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                ) : null}
              </Link>
              <Link to="/profile">
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={<User className="h-3.5 w-3.5" />}
                >
                  {auth.user.fullName.split(" ")[0]}
                </Button>
              </Link>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleLogout}
                leftIcon={<LogOut className="h-3.5 w-3.5" />}
              >
                Sign out
              </Button>
            </>
          ) : (
            <>
              <Link to="/login">
                <Button variant="ghost" size="sm">
                  Sign in
                </Button>
              </Link>
              <Link to="/register">
                <Button
                  variant="primary"
                  size="sm"
                  rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
                >
                  Get started
                </Button>
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMobileMenuOpen((open) => !open)}
          aria-expanded={mobileMenuOpen}
          aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-surface text-ink md:hidden cursor-pointer"
        >
          {mobileMenuOpen ? (
            <X className="h-4 w-4" />
          ) : (
            <Menu className="h-4 w-4" />
          )}
        </button>
      </div>

      {mobileMenuOpen ? (
        <div className="border-t border-border bg-surface px-4 py-4 md:hidden">
          <div className="flex flex-col gap-3 text-sm font-medium text-ink-secondary">
            <a
              href="/#how-it-works"
              onClick={() => setMobileMenuOpen(false)}
              className="py-1 hover:text-ink"
            >
              How it works
            </a>
            <a
              href="/#features"
              onClick={() => setMobileMenuOpen(false)}
              className="py-1 hover:text-ink"
            >
              Features
            </a>
            <a
              href="/#preview"
              onClick={() => setMobileMenuOpen(false)}
              className="py-1 hover:text-ink"
            >
              Discovery preview
            </a>
            <Link
              to="/jobs"
              onClick={() => setMobileMenuOpen(false)}
              className="py-1 hover:text-ink"
            >
              Jobs
            </Link>
            <Link
              to="/workspace"
              onClick={() => setMobileMenuOpen(false)}
              className="py-1 hover:text-ink"
            >
              Workspace
            </Link>

            {isAuthenticated ? (
              <>
                <Link
                  to="/dashboard"
                  onClick={() => setMobileMenuOpen(false)}
                  className="py-1 text-accent font-semibold"
                >
                  Dashboard
                </Link>
                <Link
                  to="/resumes"
                  onClick={() => setMobileMenuOpen(false)}
                  className="py-1 hover:text-ink"
                >
                  Resumes
                </Link>
                <Link
                  to="/alerts"
                  onClick={() => setMobileMenuOpen(false)}
                  className="py-1 hover:text-ink"
                >
                  Alerts {unreadCount > 0 ? `(${unreadCount})` : ""}
                </Link>
                <Link
                  to="/applications"
                  onClick={() => setMobileMenuOpen(false)}
                  className="py-1 hover:text-ink"
                >
                  Applications
                </Link>
                {auth?.user?.role === "ADMIN" ? (
                  <Link
                    to="/admin"
                    onClick={() => setMobileMenuOpen(false)}
                    className="py-1 hover:text-ink"
                  >
                    Admin
                  </Link>
                ) : null}
                <Link
                  to="/profile"
                  onClick={() => setMobileMenuOpen(false)}
                  className="py-1 hover:text-ink"
                >
                  Edit Profile
                </Link>
                <Button
                  variant="outline"
                  size="md"
                  onClick={handleLogout}
                  className="w-full"
                >
                  Sign out
                </Button>
              </>
            ) : (
              <div className="flex flex-col gap-2 pt-1">
                <Link to="/login" onClick={() => setMobileMenuOpen(false)}>
                  <Button variant="outline" size="md" className="w-full">
                    Sign in
                  </Button>
                </Link>
                <Link to="/register" onClick={() => setMobileMenuOpen(false)}>
                  <Button
                    variant="primary"
                    size="md"
                    className="w-full"
                    rightIcon={<ArrowRight className="h-4 w-4" />}
                  >
                    Get started
                  </Button>
                </Link>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </header>
  );
}

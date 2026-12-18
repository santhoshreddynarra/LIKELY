import { useState } from "react";
import { ArrowRight, LogOut, Menu, User, X } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { LikelyWordmark } from "@/components/brand/LikelyWordmark";
import { Button } from "@/components/ui/Button";
import { useOptionalAuth } from "@/features/auth/AuthContext";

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
  const isAuthenticated = Boolean(auth?.isAuthenticated && auth.user);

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
          {isAuthenticated ? (
            <>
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
            </>
          ) : null}
        </nav>

        <div className="hidden items-center gap-2.5 md:flex">
          {isAuthenticated && auth?.user ? (
            <>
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

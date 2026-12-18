import { useMemo, useState } from "react";
import type { JobSummary } from "@likely/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  Bookmark,
  CheckCircle2,
  Compass,
  Edit3,
  FileText,
  GraduationCap,
  LogOut,
  MapPin,
  RefreshCw,
  SlidersHorizontal,
  Sparkles
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { Navbar } from "@/components/layout/Navbar";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { JobCardSkeleton } from "@/components/ui/LoadingState";
import { useToast } from "@/components/ui/Toast";
import { useAuth } from "@/features/auth/AuthContext";
import { OpportunityCard } from "@/features/opportunities/OpportunityCard";
import { OpportunityDetailModal } from "@/features/opportunities/OpportunityDetailModal";
import {
  fetchNotifications,
  fetchRecommendedMatches,
  fetchResumes,
  fetchSavedJobs,
  recalculateMatches,
  saveJob,
  unsaveJob
} from "@/lib/api";

export function DashboardPage() {
  const navigate = useNavigate();
  const { user, profile, preference, logout } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const [inspectedJob, setInspectedJob] = useState<JobSummary | null>(null);
  const [includeIneligible, setIncludeIneligible] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const recommendedQuery = useQuery({
    queryKey: ["recommended-matches", includeIneligible],
    queryFn: () =>
      fetchRecommendedMatches({
        limit: 4,
        includeIneligible
      })
  });

  const recalculateMutation = useMutation({
    mutationFn: () => recalculateMatches(),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ["recommended-matches"] });
      void queryClient.invalidateQueries({ queryKey: ["jobs-discovery"] });
      notify({
        title: "Matches recalculated",
        description: `Updated ${res.recalculatedCount} matches (${res.eligibleCount} eligible).`,
        variant: "success"
      });
    }
  });

  const savedJobsQuery = useQuery({
    queryKey: ["saved-jobs"],
    queryFn: fetchSavedJobs
  });

  const resumesQuery = useQuery({
    queryKey: ["resumes"],
    queryFn: fetchResumes
  });

  const notificationsQuery = useQuery({
    queryKey: ["notifications", "summary"],
    queryFn: () => fetchNotifications({ limit: 3 })
  });

  const saveMutation = useMutation({
    mutationFn: async (job: JobSummary) =>
      job.isSaved ? unsaveJob(job.id) : saveJob(job.id),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ["saved-jobs"] });
      void queryClient.invalidateQueries({ queryKey: ["recommended-matches"] });
      void queryClient.invalidateQueries({ queryKey: ["jobs-discovery"] });
      notify({
        title: res.saved ? "Saved opportunity" : "Removed from saved",
        variant: "info"
      });
    }
  });

  const completionChecklist = useMemo(() => {
    const items = [
      { label: "College / University", done: Boolean(profile?.collegeName) },
      { label: "Degree & Branch", done: Boolean(profile?.degree && profile?.branch) },
      { label: "Graduation Year", done: Boolean(profile?.graduationYear) },
      {
        label: "Internship / Full-time preference",
        done: Boolean(preference?.preferredTypes?.length)
      },
      {
        label: "Preferred Roles",
        done: Boolean(preference?.preferredRoles?.length)
      },
      {
        label: "Preferred Locations",
        done: Boolean(preference?.preferredLocations?.length)
      },
      {
        label: "Work Mode",
        done: Boolean(preference?.preferredWorkModes?.length)
      },
      { label: "Technical Skills", done: Boolean(profile?.skills?.length) }
    ];
    const completedCount = items.filter((item) => item.done).length;
    const percent = Math.round((completedCount / items.length) * 100);
    return { items, completedCount, total: items.length, percent };
  }, [profile, preference]);

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      await logout();
      notify({
        title: "Signed out",
        description: "Your session cookie has been cleared.",
        variant: "info"
      });
      navigate("/login", { replace: true });
    } finally {
      setIsLoggingOut(false);
    }
  };

  const firstName = user?.fullName.split(" ")[0] || "there";

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <Navbar />

      <main className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6">
        {/* Welcome Header */}
        <div className="flex flex-col justify-between gap-4 border-b border-border pb-6 sm:flex-row sm:items-center">
          <div>
            <div className="flex items-center gap-2">
              <Badge variant="accent">Student Dashboard</Badge>
              <Badge variant="success">Onboarding Complete</Badge>
            </div>
            <h1 className="mt-2 font-display text-2xl font-bold text-ink sm:text-3xl">
              Welcome back, {firstName}
            </h1>
            <p className="mt-1 text-sm text-ink-secondary">
              Your academic background, primary resume, and preferences power
              transparent eligibility &amp; match scoring.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link to="/applications">
              <Button variant="secondary" size="md">
                Application Tracker
              </Button>
            </Link>
            <Link to="/profile">
              <Button
                variant="outline"
                size="md"
                leftIcon={<Edit3 className="h-4 w-4" />}
              >
                Edit Profile
              </Button>
            </Link>
            <Button
              variant="ghost"
              size="md"
              isLoading={isLoggingOut}
              onClick={handleLogout}
              leftIcon={<LogOut className="h-4 w-4" />}
            >
              Sign out
            </Button>
          </div>
        </div>

        {/* Summary Grid */}
        <div className="grid gap-4 lg:grid-cols-3">
          {/* Profile Completeness */}
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>Profile Completeness</CardTitle>
                <span className="font-mono text-xs font-semibold text-accent">
                  {completionChecklist.percent}%
                </span>
              </div>
              <CardDescription>
                {completionChecklist.completedCount} of {completionChecklist.total}{" "}
                onboarding areas filled
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="h-2 w-full overflow-hidden rounded-full bg-surface-muted">
                <div
                  className="h-full rounded-full bg-accent transition-all"
                  style={{ width: `${completionChecklist.percent}%` }}
                />
              </div>

              <ul className="space-y-1.5 text-xs">
                {completionChecklist.items.map((item) => (
                  <li
                    key={item.label}
                    className="flex items-center justify-between text-ink-secondary"
                  >
                    <span>{item.label}</span>
                    {item.done ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                    ) : (
                      <span className="text-[11px] text-ink-muted">Skipped</span>
                    )}
                  </li>
                ))}
              </ul>

              {completionChecklist.completedCount < completionChecklist.total ? (
                <Link to="/profile" className="block pt-1">
                  <Button variant="secondary" size="sm" className="w-full">
                    Complete skipped fields
                  </Button>
                </Link>
              ) : null}
            </CardContent>
          </Card>

          {/* Academic Eligibility Snapshot */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <GraduationCap className="h-4 w-4 text-accent" />
                <CardTitle>Academic Snapshot</CardTitle>
              </div>
              <CardDescription>
                Used to surface eligible Indian internships & fresher roles
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="rounded-lg border border-border bg-canvas p-3">
                <p className="text-ink-muted">College / University</p>
                <p className="mt-0.5 font-medium text-ink">
                  {profile?.collegeName || "Not added yet"}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-lg border border-border bg-canvas p-3">
                  <p className="text-ink-muted">Degree & Branch</p>
                  <p className="mt-0.5 font-medium text-ink">
                    {profile?.degree || profile?.branch
                      ? `${profile?.degree ?? ""} ${profile?.branch ?? ""}`.trim()
                      : "Not set"}
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-canvas p-3">
                  <p className="text-ink-muted">Graduation Batch</p>
                  <p className="mt-0.5 font-mono font-medium text-ink">
                    {profile?.graduationYear ?? "Not set"}
                  </p>
                </div>
              </div>
              <div className="rounded-lg border border-border bg-canvas p-3">
                <p className="text-ink-muted">Technical Skills</p>
                {profile?.skills && profile.skills.length > 0 ? (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {profile.skills.map((skill) => (
                      <Badge key={skill} variant="neutral">
                        {skill}
                      </Badge>
                    ))}
                  </div>
                ) : (
                  <p className="mt-0.5 text-ink-secondary">No skills added yet</p>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Preferences Snapshot */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-accent" />
                <CardTitle>Target Preferences</CardTitle>
              </div>
              <CardDescription>
                Roles, cities, work modes & opportunity types
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="rounded-lg border border-border bg-canvas p-3">
                <p className="text-ink-muted">Opportunity Types</p>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {preference?.preferredTypes?.length ? (
                    preference.preferredTypes.map((type) => (
                      <Badge key={type} variant="accent">
                        {type === "INTERNSHIP" ? "Internship" : "Fresher Job"}
                      </Badge>
                    ))
                  ) : (
                    <span className="text-ink-secondary">Not selected yet</span>
                  )}
                </div>
              </div>

              <div className="rounded-lg border border-border bg-canvas p-3">
                <p className="text-ink-muted">Preferred Roles</p>
                <p className="mt-0.5 font-medium text-ink">
                  {preference?.preferredRoles?.length
                    ? preference.preferredRoles.join(", ")
                    : "Not specified yet"}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-lg border border-border bg-canvas p-3">
                  <p className="flex items-center gap-1 text-ink-muted">
                    <MapPin className="h-3 w-3" /> Locations
                  </p>
                  <p className="mt-0.5 font-medium text-ink">
                    {preference?.preferredLocations?.length
                      ? preference.preferredLocations.join(", ")
                      : "Any"}
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-canvas p-3">
                  <p className="text-ink-muted">Work Modes</p>
                  <p className="mt-0.5 font-medium text-ink">
                    {preference?.preferredWorkModes?.length
                      ? preference.preferredWorkModes.join(", ")
                      : "Any"}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Upcoming Dashboard Skeleton Modules */}
        <div className="grid gap-4 sm:grid-cols-3">
          <Card className="bg-surface/80">
            <CardHeader>
              <div className="flex items-center justify-between">
                <Bookmark className="h-4 w-4 text-accent" />
                <Badge variant="accent">
                  {savedJobsQuery.data?.length ?? 0} saved
                </Badge>
              </div>
              <CardTitle className="mt-2">Saved Opportunities</CardTitle>
              <CardDescription>
                Bookmark roles while browsing and review them before submitting
                assisted applications.
              </CardDescription>
              <div className="pt-2">
                <Link to="/jobs?savedOnly=true">
                  <Button variant="outline" size="sm">
                    View Saved Jobs
                  </Button>
                </Link>
              </div>
            </CardHeader>
          </Card>

          <Card className="bg-surface/80">
            <CardHeader>
              <div className="flex items-center justify-between">
                <FileText className="h-4 w-4 text-accent" />
                <Badge variant="accent">
                  {resumesQuery.data?.length ?? 0} uploaded
                </Badge>
              </div>
              <CardTitle className="mt-2">Resume Intelligence</CardTitle>
              <CardDescription>
                Upload PDF or DOCX resume versions, review extracted skills &
                projects, and sync to your profile.
              </CardDescription>
              <div className="pt-2">
                <Link to="/resumes">
                  <Button variant="outline" size="sm">
                    Manage Resumes
                  </Button>
                </Link>
              </div>
            </CardHeader>
          </Card>

          <Card className="bg-surface/80">
            <CardHeader>
              <div className="flex items-center justify-between">
                <Bell className="h-4 w-4 text-accent" />
                <Badge
                  variant={
                    (notificationsQuery.data?.data.unreadCount ?? 0) > 0
                      ? "accent"
                      : "neutral"
                  }
                >
                  {notificationsQuery.data?.data.unreadCount ?? 0} unread
                </Badge>
              </div>
              <CardTitle className="mt-2">Eligibility Alerts</CardTitle>
              <CardDescription>
                Real-time Socket.IO, Email, and Telegram opt-in notifications for
                eligible opportunities.
              </CardDescription>
              <div className="pt-2">
                <Link to="/alerts">
                  <Button variant="outline" size="sm">
                    Configure Alerts
                  </Button>
                </Link>
              </div>
            </CardHeader>
          </Card>
        </div>

        {/* Recommended Jobs Dashboard Section */}
        <section className="space-y-4">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Sparkles className="h-4 w-4 text-accent" />
                <h2 className="font-display text-xl font-bold text-ink">
                  Recommended Opportunities
                </h2>
                {recommendedQuery.data?.data.summary ? (
                  <Badge variant="accent">
                    {recommendedQuery.data.data.summary.primaryResumeTitle
                      ? `Resume: ${recommendedQuery.data.data.summary.primaryResumeTitle}`
                      : "Profile-only match"}
                  </Badge>
                ) : null}
              </div>
              <p className="mt-1 text-sm text-ink-secondary">
                Ranked by hard eligibility status first, then 40/30/20/10 relevance
                scoring across skills, education, role, and location.
              </p>

              {recommendedQuery.data?.data.summary ? (
                <div className="mt-2.5 flex flex-wrap gap-2">
                  <Badge variant="success">
                    {recommendedQuery.data.data.summary.eligibleCount} Eligible
                  </Badge>
                  <Badge variant="warning">
                    {recommendedQuery.data.data.summary.possiblyEligibleCount}{" "}
                    Possibly eligible
                  </Badge>
                  <Badge variant="neutral">
                    {recommendedQuery.data.data.summary.unknownCount} Unknown
                  </Badge>
                  <Badge variant="danger">
                    {recommendedQuery.data.data.summary.ineligibleCount}{" "}
                    Ineligible
                  </Badge>
                </div>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-ink-secondary">
                <input
                  type="checkbox"
                  checked={includeIneligible}
                  onChange={(e) => setIncludeIneligible(e.target.checked)}
                  className="h-3.5 w-3.5 accent-accent"
                />
                <span>Include ineligible</span>
              </label>

              <Button
                variant="outline"
                size="sm"
                isLoading={recalculateMutation.isPending}
                onClick={() => recalculateMutation.mutate()}
                leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              >
                Recalculate
              </Button>

              <Link to="/jobs?sort=relevance">
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={<Compass className="h-3.5 w-3.5" />}
                >
                  Open Discovery Feed
                </Button>
              </Link>
            </div>
          </div>

          {recommendedQuery.isLoading ? (
            <div className="grid gap-4 md:grid-cols-2">
              <JobCardSkeleton />
              <JobCardSkeleton />
            </div>
          ) : recommendedQuery.data?.data.jobs?.length ? (
            <div className="grid gap-4 md:grid-cols-2">
              {recommendedQuery.data.data.jobs.map((job) => (
                <OpportunityCard
                  key={job.id}
                  job={job}
                  onInspect={setInspectedJob}
                  onToggleSave={(target) => saveMutation.mutate(target)}
                  isSaving={saveMutation.isPending}
                />
              ))}
            </div>
          ) : (
            <EmptyState
              title="No matching opportunities yet"
              description="Adjust your eligibility filter, complete skipped academic fields, or browse the full discovery feed."
              action={
                <Link to="/jobs">
                  <Button variant="outline" size="sm">
                    Browse all roles
                  </Button>
                </Link>
              }
            />
          )}
        </section>
      </main>

      <OpportunityDetailModal
        job={inspectedJob}
        onClose={() => setInspectedJob(null)}
      />
    </div>
  );
}

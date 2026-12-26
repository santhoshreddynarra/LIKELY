import { useState } from "react";
import { resolveJobExternalApplicationUrl } from "@/lib/externalUrl";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Bookmark,
  Building2,
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  Globe,
  MapPin,
  ShieldCheck,
  Sparkles
} from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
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
import { LoadingState } from "@/components/ui/LoadingState";
import { useToast } from "@/components/ui/Toast";
import { useOptionalAuth } from "@/features/auth/AuthContext";
import { MatchBreakdownPanel } from "@/features/matching/MatchBreakdownPanel";
import { OpportunityDetailModal } from "@/features/opportunities/OpportunityDetailModal";
import {
  fetchJobByIdentifier,
  prepareApplication,
  recalculateMatches,
  saveJob,
  unsaveJob
} from "@/lib/api";
import { cn } from "@/lib/cn";
import {
  formatCompensation,
  formatDeadline,
  formatGradYears,
  formatPostedDate,
  formatStringList
} from "@/lib/format";

const workModeLabels = {
  ONSITE: "On-site",
  HYBRID: "Hybrid",
  REMOTE: "Remote"
};

export function JobDetailPage() {
  const { identifier = "" } = useParams<{ identifier: string }>();
  const [checklistOpen, setChecklistOpen] = useState(false);
  const { notify } = useToast();
  const auth = useOptionalAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const isAuthenticated = Boolean(auth?.isAuthenticated);

  const jobQuery = useQuery({
    queryKey: ["job-detail", identifier],
    queryFn: () => fetchJobByIdentifier(identifier),
    enabled: Boolean(identifier)
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const current = jobQuery.data;
      if (!current) return null;
      return current.isSaved ? unsaveJob(current.id) : saveJob(current.id);
    },
    onSuccess: (res) => {
      if (!res) return;
      void queryClient.invalidateQueries({ queryKey: ["job-detail", identifier] });
      void queryClient.invalidateQueries({ queryKey: ["jobs-discovery"] });
      void queryClient.invalidateQueries({ queryKey: ["saved-jobs"] });
      notify({
        title: res.saved ? "Saved opportunity" : "Removed from saved",
        variant: "info"
      });
    }
  });

  const recalculateMutation = useMutation({
    mutationFn: (jobId: string) => recalculateMatches([jobId]),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["job-detail", identifier] });
      void queryClient.invalidateQueries({ queryKey: ["jobs-discovery"] });
      void queryClient.invalidateQueries({ queryKey: ["recommended-matches"] });
      notify({
        title: "Match recalculated",
        description: "Updated eligibility & score from your latest profile and resume.",
        variant: "success"
      });
    }
  });

  const prepareMutation = useMutation({
    mutationFn: (jobId: string) =>
      prepareApplication({ jobId, initialStatus: "INTERESTED" }),
    onSuccess: (prepared) => {
      void queryClient.invalidateQueries({ queryKey: ["applications"] });
      navigate(`/applications?selected=${encodeURIComponent(prepared.id)}`);
    }
  });

  const handlePrepareApplication = () => {
    if (!job) return;
    if (!isAuthenticated) {
      notify({
        title: "Sign in to prepare application",
        description: "Sign in to draft answers and track applications.",
        variant: "info"
      });
      navigate("/login");
      return;
    }
    prepareMutation.mutate(job.id);
  };

  const handleToggleSave = () => {
    if (!isAuthenticated) {
      notify({
        title: "Sign in to save opportunities",
        description: "Sign in to bookmark this role.",
        variant: "info"
      });
      navigate("/login");
      return;
    }
    saveMutation.mutate();
  };

  const job = jobQuery.data;

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <Navbar />

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <Link
          to="/jobs"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to all jobs
        </Link>

        {jobQuery.isLoading ? (
          <div className="mt-6">
            <LoadingState label="Loading opportunity details..." />
          </div>
        ) : jobQuery.isError || !job ? (
          <div className="mt-6">
            <EmptyState
              title="Opportunity not found"
              description="This role may have moved or its identifier could not be resolved."
              action={
                <Link to="/jobs">
                  <Button variant="primary" size="sm">
                    Browse active roles
                  </Button>
                </Link>
              }
            />
          </div>
        ) : (
          <div className="mt-5 space-y-6">
            {/* Header Card */}
            <Card>
              <CardHeader>
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-ink-secondary">
                      <span className="inline-flex items-center gap-1.5">
                        <Building2 className="h-3.5 w-3.5 text-ink-muted" />
                        {job.company.name}
                      </span>
                      {job.company.websiteUrl ? (
                        <a
                          href={job.company.websiteUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-accent hover:underline"
                        >
                          <Globe className="h-3 w-3" />
                          Website
                        </a>
                      ) : null}
                      <Badge
                        variant={
                          job.opportunityType === "INTERNSHIP"
                            ? "accent"
                            : "neutral"
                        }
                      >
                        {job.opportunityType === "INTERNSHIP"
                          ? "Internship"
                          : "Full-time / Fresher"}
                      </Badge>
                    </div>

                    <h1 className="mt-2 font-display text-2xl font-bold text-ink sm:text-3xl">
                      {job.title}
                    </h1>

                    <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-ink-secondary">
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-ink-muted" />
                        {job.location} · {workModeLabels[job.workMode]}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <CalendarClock className="h-3.5 w-3.5 text-ink-muted" />
                        {formatPostedDate(job.postedAt)}
                      </span>
                      <span>
                        Deadline:{" "}
                        <strong className="font-medium text-ink">
                          {formatDeadline(job.deadlineAt)}
                        </strong>
                      </span>
                      <span>
                        Verification:{" "}
                        <strong className="font-medium text-ink">
                          {job.verificationStatus === "LIVE_VERIFIED"
                            ? `Live verified${job.lastVerifiedAt ? ` (${formatPostedDate(job.lastVerifiedAt)})` : ""}`
                            : "Not recently verified"}
                        </strong>
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <Button
                      variant="outline"
                      size="md"
                      onClick={handleToggleSave}
                      isLoading={saveMutation.isPending}
                      leftIcon={
                        <Bookmark
                          className={cn(
                            "h-4 w-4",
                            job.isSaved && "fill-current text-accent"
                          )}
                        />
                      }
                    >
                      {job.isSaved ? "Saved" : "Save job"}
                    </Button>

                    <Button
                      variant="secondary"
                      size="md"
                      isLoading={prepareMutation.isPending}
                      onClick={handlePrepareApplication}
                      leftIcon={<Sparkles className="h-4 w-4 text-accent" />}
                    >
                      Prepare Assisted Application
                    </Button>

                    <Button
                      variant="outline"
                      size="md"
                      onClick={() => setChecklistOpen(true)}
                      leftIcon={<CheckCircle2 className="h-4 w-4 text-accent" />}
                    >
                      Assisted Review
                    </Button>

                    {(() => {
                      const externalLink = resolveJobExternalApplicationUrl(job);
                      if (!externalLink.url) {
                        return (
                          <Button
                            variant="outline"
                            size="md"
                            disabled
                            title="Application link unavailable"
                          >
                            Application link unavailable
                          </Button>
                        );
                      }
                      return (
                        <a
                          href={externalLink.url}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <Button
                            variant="primary"
                            size="md"
                            rightIcon={<ExternalLink className="h-4 w-4" />}
                          >
                            {externalLink.kind === "source"
                              ? "View Original Listing"
                              : "Apply on Official Site"}
                          </Button>
                        </a>
                      );
                    })()}
                  </div>
                </div>
              </CardHeader>
            </Card>

            <div className="grid gap-6 lg:grid-cols-12">
              {/* Role Description */}
              <div className="space-y-6 lg:col-span-8">
                <Card>
                  <CardHeader>
                    <CardTitle>Role Description</CardTitle>
                    <CardDescription>
                      Parsed from official source listing without synthetic
                      modifications.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <p className="whitespace-pre-line text-sm leading-relaxed text-ink-secondary">
                      {job.description}
                    </p>

                    {job.eligibilityNotes ? (
                      <div className="rounded-xl border border-border bg-canvas p-4">
                        <p className="text-xs font-semibold text-ink">
                          Additional eligibility notes
                        </p>
                        <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                          {job.eligibilityNotes}
                        </p>
                      </div>
                    ) : null}
                  </CardContent>
                </Card>

                {/* Eligibility & Resume Match Breakdown */}
                {isAuthenticated && job.match ? (
                  <MatchBreakdownPanel
                    match={job.match}
                    onRecalculate={() => recalculateMutation.mutate(job.id)}
                    isRecalculating={recalculateMutation.isPending}
                  />
                ) : auth?.isLoading ? (
                  <LoadingState label="Evaluating eligibility & match..." />
                ) : (
                  <Card className="border-accent-border bg-accent-soft/40">
                    <CardHeader>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Sparkles className="h-4 w-4 text-accent" />
                          <CardTitle>Eligibility &amp; Match Breakdown</CardTitle>
                        </div>
                        <Badge variant="accent">Sign in required</Badge>
                      </div>
                      <CardDescription>
                        Sign in and complete your profile or upload a resume to evaluate
                        hard eligibility rules (batch, degree, branch, CGPA, backlogs)
                        and transparent 40/30/20/10 relevance scoring.
                      </CardDescription>
                    </CardHeader>
                  </Card>
                )}
              </div>

              {/* Specifications & Eligibility */}
              <aside className="space-y-6 lg:col-span-4">
                <Card>
                  <CardHeader>
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="h-4 w-4 text-accent" />
                      <CardTitle>Eligibility & Compensation</CardTitle>
                    </div>
                    <CardDescription>
                      Unknown fields are shown as &ldquo;Not specified&rdquo;.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <dl className="space-y-3 text-xs">
                      <div className="flex justify-between gap-4 border-b border-border pb-2.5">
                        <dt className="text-ink-muted">Stipend / CTC</dt>
                        <dd className="font-mono font-medium text-ink text-right">
                          {formatCompensation(job)}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-4 border-b border-border pb-2.5">
                        <dt className="text-ink-muted">Graduation batch</dt>
                        <dd className="font-mono font-medium text-ink text-right">
                          {formatGradYears(job.eligibleGradYears)}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-4 border-b border-border pb-2.5">
                        <dt className="text-ink-muted">Eligible degrees</dt>
                        <dd className="font-medium text-ink text-right">
                          {formatStringList(job.eligibleDegrees)}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-4 border-b border-border pb-2.5">
                        <dt className="text-ink-muted">Eligible branches</dt>
                        <dd className="font-medium text-ink text-right">
                          {formatStringList(job.eligibleBranches)}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-4 border-b border-border pb-2.5">
                        <dt className="text-ink-muted">Minimum CGPA</dt>
                        <dd className="font-mono font-medium text-ink text-right">
                          {job.minCgpa !== null
                            ? `≥ ${job.minCgpa}`
                            : "Not specified"}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-4 border-b border-border pb-2.5">
                        <dt className="text-ink-muted">Active backlogs</dt>
                        <dd className="font-mono font-medium text-ink text-right">
                          {job.maxActiveBacklogs !== null
                            ? `≤ ${job.maxActiveBacklogs}`
                            : "Not specified"}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-4">
                        <dt className="text-ink-muted">Duration</dt>
                        <dd className="font-mono font-medium text-ink text-right">
                          {job.durationMonths
                            ? `${job.durationMonths} months`
                            : "Not specified"}
                        </dd>
                      </div>
                    </dl>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Required Skills</CardTitle>
                  </CardHeader>
                  <CardContent>
                    {job.skills.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {job.skills.map((skill) => (
                          <Badge key={skill.id} variant="neutral">
                            {skill.name}
                          </Badge>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-ink-muted">Not specified</p>
                    )}
                  </CardContent>
                </Card>
              </aside>
            </div>
          </div>
        )}
      </main>

      <OpportunityDetailModal
        job={checklistOpen ? (job ?? null) : null}
        onClose={() => setChecklistOpen(false)}
      />
    </div>
  );
}

import { useState, type FormEvent } from "react";
import type {
  AdminAuditLogSummary,
  AdminFetchRunSummary,
  AdminJobInspectionSummary,
  AdminSourceSummary,
  FetchRunStatus,
  JobStatus,
  ReviewAdminJobRequest,
  SourceHealthStatus,
  UpdateAdminSourceRequest
} from "@likely/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  Bell,
  CheckCircle2,
  ClipboardList,
  Database,
  Eye,
  Flag,
  Layers,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Search,
  Server,
  ShieldCheck,
  XCircle
} from "lucide-react";
import { Navbar } from "@/components/layout/Navbar";
import { Badge, type BadgeVariant } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { LoadingState } from "@/components/ui/LoadingState";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import {
  extractApiErrorMessage,
  fetchAdminAuditLogs,
  fetchAdminFetchRuns,
  fetchAdminJobById,
  fetchAdminJobs,
  fetchAdminOverview,
  fetchAdminSources,
  retryAdminSource,
  triggerAdminIngestion,
  reviewAdminJob,
  updateAdminSource
} from "@/lib/api";
import { cn } from "@/lib/cn";

type AdminTab = "sources" | "fetch-runs" | "jobs" | "audit-logs";

const HEALTH_BADGE_VARIANT: Record<SourceHealthStatus, BadgeVariant> = {
  HEALTHY: "success",
  DEGRADED: "warning",
  FAILING: "danger",
  UNKNOWN: "neutral"
};

const FETCH_STATUS_BADGE: Record<FetchRunStatus, BadgeVariant> = {
  COMPLETED: "success",
  FAILED: "danger",
  RUNNING: "accent",
  PENDING: "neutral"
};

const JOB_STATUS_BADGE: Record<JobStatus, BadgeVariant> = {
  ACTIVE: "success",
  POSSIBLY_CLOSED: "warning",
  EXPIRED: "danger",
  ARCHIVED: "neutral",
  DRAFT: "neutral"
};

function formatDateTime(value: string | null | undefined): string {
  if (!value) return "Never";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "Unknown";
  return parsed.toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short"
  });
}

function formatJsonPreview(value: Record<string, unknown> | null): string {
  if (!value || Object.keys(value).length === 0) return "None";
  return JSON.stringify(value);
}

export function AdminDashboardPage() {
  const queryClient = useQueryClient();
  const { notify } = useToast();

  const [activeTab, setActiveTab] = useState<AdminTab>("sources");
  const [fetchRunFilter, setFetchRunFilter] = useState<"ALL" | FetchRunStatus>(
    "FAILED"
  );
  const [jobSearchDraft, setJobSearchDraft] = useState("");
  const [jobSearchApplied, setJobSearchApplied] = useState("");
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [jobStatusFilter, setJobStatusFilter] = useState<"" | JobStatus>("");
  const [jobsPage, setJobsPage] = useState(1);
  const [auditPage, setAuditPage] = useState(1);

  const [inspectedJobId, setInspectedJobId] = useState<string | null>(null);
  const [reviewNeedsReview, setReviewNeedsReview] = useState(true);
  const [reviewReason, setReviewReason] = useState("");
  const [reviewNextStatus, setReviewNextStatus] = useState<
    "ACTIVE" | "POSSIBLY_CLOSED" | "ARCHIVED"
  >("ACTIVE");

  const overviewQuery = useQuery({
    queryKey: ["admin", "overview"],
    queryFn: () => fetchAdminOverview()
  });

  const sourcesQuery = useQuery({
    queryKey: ["admin", "sources"],
    queryFn: () => fetchAdminSources()
  });

  const fetchRunsQuery = useQuery({
    queryKey: ["admin", "fetch-runs", fetchRunFilter],
    queryFn: () =>
      fetchAdminFetchRuns({
        status: fetchRunFilter === "ALL" ? undefined : fetchRunFilter,
        limit: 40
      }),
    enabled: activeTab === "fetch-runs"
  });

  const jobsQuery = useQuery({
    queryKey: [
      "admin",
      "jobs",
      jobSearchApplied,
      flaggedOnly,
      jobStatusFilter,
      jobsPage
    ],
    queryFn: () =>
      fetchAdminJobs({
        search: jobSearchApplied || undefined,
        needsReview: flaggedOnly ? true : undefined,
        status: jobStatusFilter || undefined,
        page: jobsPage,
        limit: 15
      }),
    enabled: activeTab === "jobs"
  });

  const inspectedJobQuery = useQuery({
    queryKey: ["admin", "job-detail", inspectedJobId],
    queryFn: () => fetchAdminJobById(inspectedJobId!),
    enabled: Boolean(inspectedJobId)
  });

  const auditLogsQuery = useQuery({
    queryKey: ["admin", "audit-logs", auditPage],
    queryFn: () => fetchAdminAuditLogs({ page: auditPage, limit: 25 }),
    enabled: activeTab === "audit-logs"
  });

  const refreshAllAdminQueries = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin"] });
  };

  const toggleSourceMutation = useMutation({
    mutationFn: ({
      id,
      payload
    }: {
      id: string;
      payload: UpdateAdminSourceRequest;
    }) => updateAdminSource(id, payload),
    onSuccess: (updated: AdminSourceSummary) => {
      refreshAllAdminQueries();
      notify({
        title: updated.isActive ? "Source enabled" : "Source disabled",
        description: `${updated.name} is now ${updated.isActive ? "active" : "paused"}.`,
        variant: "success"
      });
    },
    onError: (err) => {
      notify({
        title: "Failed to update source",
        description: extractApiErrorMessage(err),
        variant: "error"
      });
    }
  });

  const retrySourceMutation = useMutation({
    mutationFn: (sourceId: string) => retryAdminSource(sourceId),
    onSuccess: (res) => {
      refreshAllAdminQueries();
      notify({
        title: "Source retry triggered",
        description: res.message,
        variant: "success"
      });
    },
    onError: (err) => {
      notify({
        title: "Source retry failed",
        description: extractApiErrorMessage(err),
        variant: "error"
      });
    }
  });

  const reviewJobMutation = useMutation({
    mutationFn: ({
      id,
      payload
    }: {
      id: string;
      payload: ReviewAdminJobRequest;
    }) => reviewAdminJob(id, payload),
    onSuccess: (updated: AdminJobInspectionSummary) => {
      refreshAllAdminQueries();
      notify({
        title: updated.needsReview
          ? "Listing flagged for review"
          : "Review resolved",
        description: `${updated.title} (${updated.status}) updated and logged.`,
        variant: "success"
      });
      setInspectedJobId(null);
    },
    onError: (err) => {
      notify({
        title: "Failed to update listing review",
        description: extractApiErrorMessage(err),
        variant: "error"
      });
    }
  });

  const openJobInspector = (job: AdminJobInspectionSummary) => {
    setInspectedJobId(job.id);
    setReviewNeedsReview(!job.needsReview ? true : false);
    setReviewReason(job.reviewReason ?? "");
    const mappedStatus =
      job.status === "POSSIBLY_CLOSED" || job.status === "ARCHIVED"
        ? job.status
        : "ACTIVE";
    setReviewNextStatus(mappedStatus);
  };

  const handleJobSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    setJobsPage(1);
    setJobSearchApplied(jobSearchDraft.trim());
  };

  const overview = overviewQuery.data;
  const sources = sourcesQuery.data ?? [];
  const inspectedJob = inspectedJobQuery.data ?? null;

  return (
    <div className="min-h-screen bg-canvas">
      <Navbar />

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-accent-border bg-accent-soft px-2.5 py-0.5 text-xs font-medium text-accent">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Administrator Console
            </div>
            <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              Admin Operations & Monitoring
            </h1>
            <p className="mt-1 text-sm text-ink-secondary">
              Monitor discovery pipelines, manage ATS source health, inspect
              normalized listings, and review administrative audit logs.
            </p>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={refreshAllAdminQueries}
            leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
          >
            Refresh metrics
          </Button>
        </div>

        {overviewQuery.isLoading ? (
          <LoadingState label="Gathering database, queue worker, and notification metrics..." />
        ) : overviewQuery.isError || !overview ? (
          <EmptyState
            icon={<AlertTriangle className="h-5 w-5 text-danger" />}
            title="Unable to load admin metrics"
            description={extractApiErrorMessage(overviewQuery.error)}
            action={
              <Button size="sm" onClick={() => overviewQuery.refetch()}>
                Retry
              </Button>
            }
          />
        ) : (
          <>
            {/* KPI Overview Grid */}
            <section
              aria-label="Platform metrics summary"
              className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5"
            >
              <Card>
                <CardContent className="p-4">
                  <div className="flex items-center justify-between text-xs font-medium text-ink-secondary">
                    <span>Total Jobs</span>
                    <Layers className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                  </div>
                  <p className="mt-2 font-display text-2xl font-bold text-ink">
                    {overview.totalJobs}
                  </p>
                  <p className="mt-1 text-xs text-ink-muted">
                    {overview.possiblyClosedJobs} possibly closed ·{" "}
                    {overview.expiredJobs} expired
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="p-4">
                  <div className="flex items-center justify-between text-xs font-medium text-ink-secondary">
                    <span>Active Listings</span>
                    <CheckCircle2
                      className="h-4 w-4 text-success"
                      aria-hidden="true"
                    />
                  </div>
                  <p className="mt-2 font-display text-2xl font-bold text-ink">
                    {overview.activeJobs}
                  </p>
                  <p className="mt-1 text-xs text-ink-muted">
                    {overview.flaggedForReviewCount} flagged for review
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="p-4">
                  <div className="flex items-center justify-between text-xs font-medium text-ink-secondary">
                    <span>Discovered Today</span>
                    <Activity
                      className="h-4 w-4 text-accent"
                      aria-hidden="true"
                    />
                  </div>
                  <p className="mt-2 font-display text-2xl font-bold text-ink">
                    {overview.jobsDiscoveredToday}
                  </p>
                  <p className="mt-1 text-xs text-ink-muted">
                    {overview.jobsDiscoveredLast24h} in last 24h
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="p-4">
                  <div className="flex items-center justify-between text-xs font-medium text-ink-secondary">
                    <span>Duplicates Skipped</span>
                    <Database
                      className="h-4 w-4 text-ink-muted"
                      aria-hidden="true"
                    />
                  </div>
                  <p className="mt-2 font-display text-2xl font-bold text-ink">
                    {overview.duplicateCountTotal}
                  </p>
                  <p className="mt-1 text-xs text-ink-muted">
                    {overview.duplicateCountToday} skipped today
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="p-4">
                  <div className="flex items-center justify-between text-xs font-medium text-ink-secondary">
                    <span>Source Health</span>
                    <Server
                      className="h-4 w-4 text-ink-muted"
                      aria-hidden="true"
                    />
                  </div>
                  <p className="mt-2 font-display text-2xl font-bold text-ink">
                    {overview.activeSourcesCount} active
                  </p>
                  <p className="mt-1 text-xs text-ink-muted">
                    {overview.sourceHealthCounts.FAILING} failing ·{" "}
                    {overview.failedRunsLast24h} failed runs (24h)
                  </p>
                </CardContent>
              </Card>
            </section>

            {/* Live Ingestion Statistics (Database-Backed Breakdown Across 5 Approved Sources) */}
            {overview.liveIngestionStats ? (
              <Card aria-label="Live ingestion statistics">
                <CardHeader className="pb-3">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <CardTitle className="text-base">
                        Live Ingestion Statistics
                      </CardTitle>
                      <CardDescription>
                        Distinct open opportunities across approved official
                        sources (Official Career Portals, Greenhouse, Lever,
                        Ashby, Workday, and LinkedIn Jobs).
                      </CardDescription>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="accent">
                        Last Sync:{" "}
                        {formatDateTime(
                          overview.liveIngestionStats.lastSuccessfulSyncAt
                        )}
                      </Badge>
                      {overview.liveIngestionStats.nativeWorker ? (
                        <Badge variant="neutral">
                          Next Sync:{" "}
                          {formatDateTime(
                            overview.liveIngestionStats.nativeWorker
                              .nextScheduledSyncAt
                          )}
                        </Badge>
                      ) : null}
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          void triggerAdminIngestion().then((res) => {
                            notify({
                              title: res.executed
                                ? "Ingestion completed"
                                : "Ingestion skipped",
                              description:
                                res.reason ??
                                "RapidAPI Career Site Jobs sync finished.",
                              variant: res.executed ? "success" : "info"
                            });
                            void queryClient.invalidateQueries({
                              queryKey: ["admin", "overview"]
                            });
                          });
                        }}
                      >
                        Run Ingestion Now
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-5">
                    <div className="rounded-xl border border-border bg-surface-muted/60 p-3">
                      <p className="text-xs text-ink-muted">
                        Open Verified Jobs
                      </p>
                      <p className="mt-1 font-display text-xl font-bold text-ink">
                        {overview.liveIngestionStats.openVerifiedJobs}
                      </p>
                    </div>
                    <div className="rounded-xl border border-border bg-surface-muted/60 p-3">
                      <p className="text-xs text-ink-muted">Open Internships</p>
                      <p className="mt-1 font-display text-xl font-bold text-ink">
                        {overview.liveIngestionStats.openInternships}
                      </p>
                    </div>
                    <div className="rounded-xl border border-border bg-surface-muted/60 p-3">
                      <p className="text-xs text-ink-muted">
                        Open Fresher Roles
                      </p>
                      <p className="mt-1 font-display text-xl font-bold text-ink">
                        {overview.liveIngestionStats.openFresherJobs}
                      </p>
                    </div>
                    <div className="rounded-xl border border-border bg-surface-muted/60 p-3">
                      <p className="text-xs text-ink-muted">
                        Discovered Today
                      </p>
                      <p className="mt-1 font-display text-xl font-bold text-ink">
                        {overview.liveIngestionStats.jobsDiscoveredToday}
                      </p>
                    </div>
                    <div className="rounded-xl border border-border bg-surface-muted/60 p-3">
                      <p className="text-xs text-ink-muted">Expired / Closed</p>
                      <p className="mt-1 font-display text-xl font-bold text-ink">
                        {overview.liveIngestionStats.expiredOrClosedJobs}
                      </p>
                    </div>
                  </div>

                  <div className="grid gap-2.5 sm:grid-cols-5">
                    {(
                      [
                        {
                          label: "LinkedIn",
                          value:
                            overview.liveIngestionStats.countsBySource.linkedin
                        },
                        {
                          label: "Company Careers",
                          value:
                            overview.liveIngestionStats.countsBySource
                              .companyCareers
                        },
                        {
                          label: "Greenhouse",
                          value:
                            overview.liveIngestionStats.countsBySource
                              .greenhouse
                        },
                        {
                          label: "Workday",
                          value:
                            overview.liveIngestionStats.countsBySource.workday
                        }
                      ] as const
                    ).map((item) => (
                      <div
                        key={item.label}
                        className="flex items-center justify-between rounded-lg border border-border bg-surface px-3 py-2 text-xs"
                      >
                        <span className="font-medium text-ink-secondary">
                          {item.label}
                        </span>
                        <span className="font-mono font-semibold text-ink">
                          {item.value}
                        </span>
                      </div>
                    ))}
                  </div>

                  {overview.liveIngestionStats.sourceErrors.length > 0 ? (
                    <div className="space-y-2 rounded-xl border border-red-200 bg-danger-soft/50 p-3">
                      <p className="text-xs font-semibold text-danger">
                        Source-Specific Ingestion Errors (
                        {overview.liveIngestionStats.sourceErrors.length})
                      </p>
                      <div className="space-y-1.5">
                        {overview.liveIngestionStats.sourceErrors.map((err) => (
                          <div
                            key={err.sourceId}
                            className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink"
                          >
                            <span className="font-medium">
                              {err.sourceName} ({err.adapterType})
                            </span>
                            <span className="text-danger">
                              {err.lastErrorMessage ??
                                `${err.consecutiveFailures} consecutive failures`}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            ) : null}

            {/* Worker Status & Notification Delivery Stats */}
            <section className="grid gap-4 lg:grid-cols-2">
              <Card>
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <CardTitle className="text-base">
                        Ingestion & Queue Worker Status
                      </CardTitle>
                      <CardDescription>
                        Redis broker health, active fetch runs, and BullMQ queue
                        depths
                      </CardDescription>
                    </div>
                    <Badge
                      variant={
                        overview.workerStatus.redisStatus === "up"
                          ? "success"
                          : overview.workerStatus.redisStatus === "down"
                            ? "danger"
                            : "warning"
                      }
                    >
                      Redis: {overview.workerStatus.redisStatus}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="grid grid-cols-3 gap-3 rounded-xl border border-border bg-surface-muted/60 p-3 text-xs">
                    <div>
                      <p className="text-ink-muted">Alert Worker</p>
                      <p className="mt-0.5 font-semibold text-ink">
                        {overview.workerStatus.notificationWorkerRunning
                          ? "Running"
                          : "Idle / Offline"}
                      </p>
                    </div>
                    <div>
                      <p className="text-ink-muted">Active Fetches</p>
                      <p className="mt-0.5 font-semibold text-ink">
                        {overview.workerStatus.activeFetchRuns} running
                      </p>
                    </div>
                    <div>
                      <p className="text-ink-muted">Last Fetch</p>
                      <p className="mt-0.5 font-semibold text-ink">
                        {formatDateTime(overview.workerStatus.lastFetchAt)}
                      </p>
                    </div>
                  </div>

                  <div className="divide-y divide-border rounded-xl border border-border">
                    {overview.workerStatus.queues.map((q) => (
                      <div
                        key={q.name}
                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                      >
                        <span className="font-mono font-medium text-ink">
                          {q.name}
                        </span>
                        <div className="flex flex-wrap items-center gap-3 text-ink-secondary">
                          <span>Wait: {q.waiting}</span>
                          <span>Active: {q.active}</span>
                          <span>Done: {q.completed}</span>
                          <span
                            className={
                              q.failed > 0
                                ? "font-semibold text-danger"
                                : undefined
                            }
                          >
                            Failed: {q.failed}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <CardTitle className="text-base">
                        Notification Delivery Statistics
                      </CardTitle>
                      <CardDescription>
                        Channel dispatch outcomes across In-App, Email, and
                        Telegram
                      </CardDescription>
                    </div>
                    <Bell className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="grid grid-cols-3 gap-3 rounded-xl border border-border bg-surface-muted/60 p-3 text-xs">
                    <div>
                      <p className="text-ink-muted">Total Alerts</p>
                      <p className="mt-0.5 font-semibold text-ink">
                        {overview.notificationStats.totalNotifications}
                      </p>
                    </div>
                    <div>
                      <p className="text-ink-muted">Last 24h</p>
                      <p className="mt-0.5 font-semibold text-ink">
                        {overview.notificationStats.last24hNotifications}
                      </p>
                    </div>
                    <div>
                      <p className="text-ink-muted">Unread</p>
                      <p className="mt-0.5 font-semibold text-ink">
                        {overview.notificationStats.unreadNotifications}
                      </p>
                    </div>
                  </div>

                  <div className="divide-y divide-border rounded-xl border border-border">
                    {(["IN_APP", "EMAIL", "TELEGRAM"] as const).map(
                      (channel) => {
                        const stat =
                          overview.notificationStats.deliveriesByChannel[
                            channel
                          ];
                        return (
                          <div
                            key={channel}
                            className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                          >
                            <span className="font-medium text-ink">
                              {channel}
                            </span>
                            <div className="flex flex-wrap items-center gap-3 text-ink-secondary">
                              <span className="text-success font-medium">
                                Sent: {stat.sent}
                              </span>
                              <span>Pending: {stat.pending}</span>
                              <span>Skipped: {stat.skipped}</span>
                              <span
                                className={
                                  stat.failed > 0
                                    ? "font-semibold text-danger"
                                    : undefined
                                }
                              >
                                Failed: {stat.failed}
                              </span>
                            </div>
                          </div>
                        );
                      }
                    )}
                  </div>
                </CardContent>
              </Card>
            </section>
          </>
        )}

        {/* Operations Tab Bar */}
        <div
          className="flex flex-wrap gap-2 border-b border-border pb-3"
          role="tablist"
          aria-label="Admin sections"
        >
          {(
            [
              { id: "sources", label: "Sources & Health" },
              { id: "fetch-runs", label: "Fetch Logs" },
              { id: "jobs", label: "Job Inspector" },
              { id: "audit-logs", label: "Audit Logs" }
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "rounded-lg px-3.5 py-2 text-sm font-medium transition-colors cursor-pointer",
                activeTab === tab.id
                  ? "bg-ink text-white"
                  : "bg-surface text-ink-secondary border border-border hover:bg-surface-muted hover:text-ink"
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* TAB 1: Sources & Health */}
        {activeTab === "sources" ? (
          <Card>
            <CardHeader>
              <CardTitle>Discovery Sources & Health</CardTitle>
              <CardDescription>
                Enable or pause adapters, check last successful fetch times, and
                trigger manual retries. Internal credentials are strictly
                redacted.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {sourcesQuery.isLoading ? (
                <LoadingState label="Fetching registered ingestion sources..." />
              ) : sources.length === 0 ? (
                <EmptyState
                  title="No job sources registered"
                  description="Run source sync from the ingestion runner to register career sources."
                />
              ) : (
                <div className="space-y-3">
                  {sources.map((src) => (
                    <div
                      key={src.id}
                      className="flex flex-col gap-4 rounded-xl border border-border bg-surface p-4 lg:flex-row lg:items-center lg:justify-between"
                    >
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display text-sm font-semibold text-ink">
                            {src.name}
                          </h3>
                          <Badge variant={HEALTH_BADGE_VARIANT[src.healthStatus]}>
                            {src.healthStatus}
                          </Badge>
                          <Badge variant={src.isActive ? "accent" : "neutral"}>
                            {src.isActive ? "Active" : "Disabled"}
                          </Badge>
                          <span className="rounded bg-surface-muted px-2 py-0.5 font-mono text-xs text-ink-secondary">
                            {src.adapterType}
                          </span>
                        </div>

                        <p className="text-xs text-ink-secondary break-all">
                          {src.baseUrl}
                        </p>

                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
                          <span>
                            Jobs: {src.activeJobCount} active /{" "}
                            {src.totalJobCount} total
                          </span>
                          <span>
                            Last success: {formatDateTime(src.lastSuccessAt)}
                          </span>
                          <span>
                            Failures: {src.consecutiveFailures} consecutive (
                            {src.failedRunsCount} total)
                          </span>
                          <span>Rate limit: {src.rateLimitMs} ms</span>
                        </div>

                        {src.lastErrorMessage ? (
                          <p className="text-xs text-danger">
                            Last error: {src.lastErrorMessage}
                          </p>
                        ) : null}

                        {src.safeConfig ? (
                          <p className="font-mono text-[11px] text-ink-muted break-all">
                            Config: {formatJsonPreview(src.safeConfig)}
                          </p>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={toggleSourceMutation.isPending}
                          onClick={() =>
                            toggleSourceMutation.mutate({
                              id: src.id,
                              payload: { isActive: !src.isActive }
                            })
                          }
                          leftIcon={
                            src.isActive ? (
                              <PauseCircle className="h-3.5 w-3.5" />
                            ) : (
                              <PlayCircle className="h-3.5 w-3.5" />
                            )
                          }
                        >
                          {src.isActive ? "Disable" : "Enable"}
                        </Button>

                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={
                            !src.isActive || retrySourceMutation.isPending
                          }
                          onClick={() => retrySourceMutation.mutate(src.id)}
                          leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                        >
                          Retry source
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        ) : null}

        {/* TAB 2: Fetch Logs */}
        {activeTab === "fetch-runs" ? (
          <Card>
            <CardHeader>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle>Ingestion Fetch Logs</CardTitle>
                  <CardDescription>
                    Inspect failed or completed ingestion runs and sanitized
                    run metadata.
                  </CardDescription>
                </div>

                <div className="flex items-center gap-2">
                  {(["FAILED", "ALL", "COMPLETED"] as const).map((status) => (
                    <Button
                      key={status}
                      size="sm"
                      variant={
                        fetchRunFilter === status ? "primary" : "outline"
                      }
                      onClick={() => setFetchRunFilter(status)}
                    >
                      {status === "ALL" ? "All runs" : status}
                    </Button>
                  ))}
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {fetchRunsQuery.isLoading ? (
                <LoadingState label="Fetching ingestion run history..." />
              ) : (fetchRunsQuery.data ?? []).length === 0 ? (
                <EmptyState
                  title="No matching fetch runs"
                  description="No ingestion runs matched the selected status filter."
                />
              ) : (
                <div className="space-y-3">
                  {(fetchRunsQuery.data as AdminFetchRunSummary[]).map(
                    (run) => (
                      <div
                        key={run.id}
                        className="rounded-xl border border-border bg-surface p-4 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-sm text-ink">
                              {run.sourceName ?? run.sourceSlug}
                            </span>
                            <Badge variant={FETCH_STATUS_BADGE[run.status]}>
                              {run.status}
                            </Badge>
                          </div>
                          <span className="text-xs text-ink-muted">
                            Started {formatDateTime(run.startedAt)}
                            {run.durationMs !== null
                              ? ` · ${run.durationMs} ms`
                              : ""}
                          </span>
                        </div>

                        <div className="flex flex-wrap gap-4 text-xs text-ink-secondary">
                          <span>Found: {run.itemsFound}</span>
                          <span>Created: {run.itemsCreated}</span>
                          <span>Updated: {run.itemsUpdated}</span>
                          <span>Duplicates skipped: {run.itemsSkipped}</span>
                          <span>Closed: {run.itemsMarkedClosed}</span>
                        </div>

                        {run.errorMessage ? (
                          <div className="rounded-lg border border-red-200 bg-danger-soft px-3 py-2 text-xs text-danger">
                            {run.errorMessage}
                          </div>
                        ) : null}

                        {run.metadata ? (
                          <p className="font-mono text-[11px] text-ink-muted break-all">
                            Metadata: {formatJsonPreview(run.metadata)}
                          </p>
                        ) : null}
                      </div>
                    )
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        ) : null}

        {/* TAB 3: Normalized Job Inspector */}
        {activeTab === "jobs" ? (
          <Card>
            <CardHeader>
              <CardTitle>Normalized Job Data Inspector</CardTitle>
              <CardDescription>
                Inspect parsed fields, eligibility constraints, and flag
                inaccurate listings for review.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form
                onSubmit={handleJobSearchSubmit}
                className="flex flex-col gap-3 sm:flex-row sm:items-end"
              >
                <div className="flex-1">
                  <Input
                    label="Search normalized jobs"
                    placeholder="Title, company, or location..."
                    value={jobSearchDraft}
                    onChange={(e) => setJobSearchDraft(e.target.value)}
                    leftIcon={<Search className="h-4 w-4" aria-hidden="true" />}
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-ink">
                    Status
                  </label>
                  <select
                    aria-label="Job status filter"
                    value={jobStatusFilter}
                    onChange={(e) => {
                      setJobsPage(1);
                      setJobStatusFilter(e.target.value as "" | JobStatus);
                    }}
                    className="h-10 rounded-lg border border-border-strong bg-surface px-3 text-sm text-ink"
                  >
                    <option value="">All statuses</option>
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="POSSIBLY_CLOSED">POSSIBLY_CLOSED</option>
                    <option value="EXPIRED">EXPIRED</option>
                    <option value="ARCHIVED">ARCHIVED</option>
                  </select>
                </div>

                <label className="inline-flex h-10 items-center gap-2 rounded-lg border border-border bg-surface-muted px-3 text-xs font-medium text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={flaggedOnly}
                    onChange={(e) => {
                      setJobsPage(1);
                      setFlaggedOnly(e.target.checked);
                    }}
                  />
                  Flagged only
                </label>

                <Button type="submit" size="md">
                  Filter
                </Button>
              </form>

              {jobsQuery.isLoading ? (
                <LoadingState label="Querying normalized job catalog..." />
              ) : (jobsQuery.data?.items ?? []).length === 0 ? (
                <EmptyState
                  title="No jobs matched"
                  description="Adjust search terms or status filters to inspect listings."
                />
              ) : (
                <div className="space-y-3">
                  {jobsQuery.data!.items.map((job) => (
                    <div
                      key={job.id}
                      className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display text-sm font-semibold text-ink">
                            {job.title}
                          </h3>
                          <Badge variant={JOB_STATUS_BADGE[job.status]}>
                            {job.status}
                          </Badge>
                          {job.needsReview ? (
                            <Badge variant="danger">
                              <Flag className="h-3 w-3" aria-hidden="true" />
                              Needs Review
                            </Badge>
                          ) : null}
                        </div>

                        <p className="text-xs text-ink-secondary">
                          {job.companyName} · {job.location} ·{" "}
                          {job.opportunityType} · {job.workMode}
                        </p>

                        <p className="text-xs text-ink-muted">
                          Source: {job.sourceName ?? "Unknown"} · Batches:{" "}
                          {job.eligibleGradYears.length > 0
                            ? job.eligibleGradYears.join(", ")
                            : "Not specified"}{" "}
                          · Skills: {job.skills.length}
                        </p>

                        {job.reviewReason ? (
                          <p className="text-xs text-danger">
                            Review note: {job.reviewReason}
                          </p>
                        ) : null}
                      </div>

                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openJobInspector(job)}
                        leftIcon={<Eye className="h-3.5 w-3.5" />}
                      >
                        Inspect & review
                      </Button>
                    </div>
                  ))}

                  {jobsQuery.data?.meta && jobsQuery.data.meta.totalPages > 1 ? (
                    <div className="flex items-center justify-between pt-2 text-xs text-ink-secondary">
                      <span>
                        Page {jobsQuery.data.meta.page} of{" "}
                        {jobsQuery.data.meta.totalPages} (
                        {jobsQuery.data.meta.total} total)
                      </span>
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={jobsPage <= 1}
                          onClick={() => setJobsPage((p) => Math.max(1, p - 1))}
                        >
                          Previous
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={jobsPage >= jobsQuery.data.meta.totalPages}
                          onClick={() => setJobsPage((p) => p + 1)}
                        >
                          Next
                        </Button>
                      </div>
                    </div>
                  ) : null}
                </div>
              )}
            </CardContent>
          </Card>
        ) : null}

        {/* TAB 4: Admin Audit Logs */}
        {activeTab === "audit-logs" ? (
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle>Administrative Audit Logs</CardTitle>
                  <CardDescription>
                    Immutable log of every source configuration change, retry
                    trigger, and job review decision.
                  </CardDescription>
                </div>
                <ClipboardList
                  className="h-4 w-4 text-ink-muted"
                  aria-hidden="true"
                />
              </div>
            </CardHeader>
            <CardContent>
              {auditLogsQuery.isLoading ? (
                <LoadingState label="Retrieving administrative action history..." />
              ) : (auditLogsQuery.data?.items ?? []).length === 0 ? (
                <EmptyState
                  title="No audit events yet"
                  description="Administrative actions on sources and jobs will be recorded here."
                />
              ) : (
                <div className="space-y-3">
                  {(auditLogsQuery.data!.items as AdminAuditLogSummary[]).map(
                    (entry) => (
                      <div
                        key={entry.id}
                        className="rounded-xl border border-border bg-surface p-4 space-y-1.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant="accent">{entry.action}</Badge>
                            <span className="font-mono text-xs text-ink-muted">
                              {entry.targetType}:{entry.targetId}
                            </span>
                          </div>
                          <span className="text-xs text-ink-muted">
                            {formatDateTime(entry.createdAt)}
                          </span>
                        </div>

                        <p className="text-sm font-medium text-ink">
                          {entry.summary}
                        </p>
                        <p className="text-xs text-ink-secondary">
                          By {entry.adminName} ({entry.adminEmail})
                        </p>

                        <div className="grid gap-2 pt-1 font-mono text-[11px] text-ink-muted sm:grid-cols-2">
                          <div>
                            Previous: {formatJsonPreview(entry.previousState)}
                          </div>
                          <div>New: {formatJsonPreview(entry.newState)}</div>
                        </div>
                      </div>
                    )
                  )}

                  {auditLogsQuery.data?.meta &&
                  auditLogsQuery.data.meta.totalPages > 1 ? (
                    <div className="flex items-center justify-between pt-2 text-xs text-ink-secondary">
                      <span>
                        Page {auditLogsQuery.data.meta.page} of{" "}
                        {auditLogsQuery.data.meta.totalPages}
                      </span>
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={auditPage <= 1}
                          onClick={() =>
                            setAuditPage((p) => Math.max(1, p - 1))
                          }
                        >
                          Previous
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={
                            auditPage >= auditLogsQuery.data.meta.totalPages
                          }
                          onClick={() => setAuditPage((p) => p + 1)}
                        >
                          Next
                        </Button>
                      </div>
                    </div>
                  ) : null}
                </div>
              )}
            </CardContent>
          </Card>
        ) : null}
      </main>

      {/* Normalized Job Inspection & Review Modal */}
      <Modal
        isOpen={Boolean(inspectedJobId)}
        onClose={() => setInspectedJobId(null)}
        title={inspectedJob ? inspectedJob.title : "Inspect Normalized Job"}
        description={
          inspectedJob
            ? `${inspectedJob.companyName} · External ID: ${inspectedJob.externalId ?? "N/A"}`
            : "Loading normalized record..."
        }
        maxWidthClassName="max-w-2xl"
      >
        {inspectedJobQuery.isLoading || !inspectedJob ? (
          <LoadingState label="Fetching structured job attributes..." />
        ) : (
          <div className="max-h-[75vh] overflow-y-auto space-y-4 pr-1 text-xs">
            <div className="grid gap-3 rounded-xl border border-border bg-surface-muted/50 p-3 sm:grid-cols-2">
              <div>
                <span className="text-ink-muted">Canonical URL:</span>
                <p className="font-mono break-all text-ink">
                  {inspectedJob.canonicalUrl}
                </p>
              </div>
              <div>
                <span className="text-ink-muted">Apply URL:</span>
                <p className="font-mono break-all text-ink">
                  {inspectedJob.applyUrl}
                </p>
              </div>
              <div>
                <span className="text-ink-muted">Graduation Years:</span>
                <p className="font-medium text-ink">
                  {inspectedJob.eligibleGradYears.length > 0
                    ? inspectedJob.eligibleGradYears.join(", ")
                    : "Not specified"}
                </p>
              </div>
              <div>
                <span className="text-ink-muted">Degrees / Branches:</span>
                <p className="font-medium text-ink">
                  {inspectedJob.eligibleDegrees.join(", ") || "Not specified"} /{" "}
                  {inspectedJob.eligibleBranches.join(", ") || "Not specified"}
                </p>
              </div>
              <div>
                <span className="text-ink-muted">Min CGPA / Backlogs:</span>
                <p className="font-medium text-ink">
                  {inspectedJob.minCgpa ?? "Not specified"} /{" "}
                  {inspectedJob.maxActiveBacklogs ?? "Not specified"}
                </p>
              </div>
              <div>
                <span className="text-ink-muted">Content Hash:</span>
                <p className="font-mono break-all text-ink">
                  {inspectedJob.contentHash ?? "None"}
                </p>
              </div>
            </div>

            <div>
              <p className="font-medium text-ink mb-1">Extracted Skills</p>
              <div className="flex flex-wrap gap-1.5">
                {inspectedJob.skills.length === 0 ? (
                  <span className="text-ink-muted">No skills extracted</span>
                ) : (
                  inspectedJob.skills.map((s) => (
                    <Badge
                      key={s.normalizedName}
                      variant={s.isRequired ? "accent" : "neutral"}
                    >
                      {s.name}
                    </Badge>
                  ))
                )}
              </div>
            </div>

            <div className="space-y-3 rounded-xl border border-border p-4">
              <p className="font-semibold text-sm text-ink">
                Listing Review Controls
              </p>

              <label className="flex items-center gap-2 text-xs font-medium text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={reviewNeedsReview}
                  onChange={(e) => setReviewNeedsReview(e.target.checked)}
                />
                Flag listing as incorrect / needing data review
              </label>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink">
                    Listing status
                  </label>
                  <select
                    aria-label="Review next job status"
                    value={reviewNextStatus}
                    onChange={(e) =>
                      setReviewNextStatus(
                        e.target.value as
                          | "ACTIVE"
                          | "POSSIBLY_CLOSED"
                          | "ARCHIVED"
                      )
                    }
                    className="h-9 w-full rounded-lg border border-border-strong bg-surface px-2.5 text-xs text-ink"
                  >
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="POSSIBLY_CLOSED">POSSIBLY_CLOSED</option>
                    <option value="ARCHIVED">ARCHIVED</option>
                  </select>
                </div>

                <Input
                  label="Review reason / resolution note"
                  placeholder="e.g. Broken apply URL or duplicate posting"
                  value={reviewReason}
                  onChange={(e) => setReviewReason(e.target.value)}
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setInspectedJobId(null)}
                >
                  Cancel
                </Button>
                <Button
                  size="sm"
                  variant={reviewNeedsReview ? "danger" : "primary"}
                  disabled={reviewJobMutation.isPending}
                  onClick={() =>
                    reviewJobMutation.mutate({
                      id: inspectedJob.id,
                      payload: {
                        needsReview: reviewNeedsReview,
                        reviewReason: reviewReason.trim() || null,
                        nextStatus: reviewNextStatus
                      }
                    })
                  }
                  leftIcon={
                    reviewNeedsReview ? (
                      <Flag className="h-3.5 w-3.5" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5" />
                    )
                  }
                >
                  {reviewNeedsReview ? "Save Review Flag" : "Resolve & Save"}
                </Button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

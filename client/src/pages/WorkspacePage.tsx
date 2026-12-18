import { useEffect, useState } from "react";
import type { JobSummary, OpportunityType } from "@likely/shared";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  CheckCircle2,
  Database,
  Radio,
  RefreshCw,
  Search
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import type { WorkspaceSection } from "@/components/layout/Sidebar";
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
import { Input } from "@/components/ui/Input";
import { JobCardSkeleton, LoadingState } from "@/components/ui/LoadingState";
import { useToast } from "@/components/ui/Toast";
import { OpportunityCard } from "@/features/opportunities/OpportunityCard";
import { OpportunityDetailModal } from "@/features/opportunities/OpportunityDetailModal";
import { fetchHealthStatus, fetchJobs } from "@/lib/api";
import { getRealtimeSocket } from "@/lib/socket";

export function WorkspacePage() {
  const { notify } = useToast();
  const [activeSection, setActiveSection] =
    useState<WorkspaceSection>("discover");
  const [search, setSearch] = useState("");
  const [opportunityType, setOpportunityType] = useState<
    "ALL" | OpportunityType
  >("ALL");
  const [inspectedJob, setInspectedJob] = useState<JobSummary | null>(null);
  const [socketConnected, setSocketConnected] = useState(false);

  // Sample interactive student eligibility state for Phase 1 UI preview
  const [branch, setBranch] = useState("CSE");
  const [gradYear, setGradYear] = useState("2027");
  const [cgpa, setCgpa] = useState("7.6");

  const jobsQuery = useQuery({
    queryKey: ["workspace-jobs", search, opportunityType],
    queryFn: () =>
      fetchJobs({
        limit: 12,
        search: search.trim() || undefined,
        opportunityType: opportunityType === "ALL" ? undefined : opportunityType
      })
  });

  const healthQuery = useQuery({
    queryKey: ["platform-health"],
    queryFn: fetchHealthStatus
  });

  useEffect(() => {
    const socket = getRealtimeSocket();
    const onConnect = () => setSocketConnected(true);
    const onDisconnect = () => setSocketConnected(false);

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);

    if (!socket.connected) {
      socket.connect();
    } else {
      setSocketConnected(true);
    }

    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
    };
  }, []);

  const jobs = jobsQuery.data?.data ?? [];

  return (
    <AppShell
      activeSection={activeSection}
      onSelectSection={setActiveSection}
    >
      {activeSection === "discover" ? (
        <div className="space-y-6">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <h1 className="font-display text-2xl font-bold text-ink">
                Opportunity Discovery
              </h1>
              <p className="mt-1 text-sm text-ink-secondary">
                Live roles served from PostgreSQL via{" "}
                <code className="font-mono text-xs text-ink">/api/v1/jobs</code>.
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => jobsQuery.refetch()}
              isLoading={jobsQuery.isFetching}
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            >
              Refresh feed
            </Button>
          </div>

          <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="w-full sm:max-w-xs">
              <Input
                placeholder="Search title, company, city..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                leftIcon={<Search className="h-4 w-4" />}
                aria-label="Search workspace opportunities"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              {(
                [
                  { label: "All", value: "ALL" },
                  { label: "Internships", value: "INTERNSHIP" },
                  { label: "Fresher Jobs", value: "FRESHER_JOB" }
                ] as const
              ).map((tab) => (
                <Button
                  key={tab.value}
                  size="sm"
                  variant={opportunityType === tab.value ? "primary" : "secondary"}
                  onClick={() => setOpportunityType(tab.value)}
                >
                  {tab.label}
                </Button>
              ))}
            </div>
          </div>

          {jobsQuery.isLoading ? (
            <div className="grid gap-4 lg:grid-cols-2">
              <JobCardSkeleton />
              <JobCardSkeleton />
            </div>
          ) : jobsQuery.isError ? (
            <EmptyState
              title="Could not load opportunities from the API"
              description="Ensure the Express backend and PostgreSQL database are running, then retry."
              action={
                <Button variant="primary" size="sm" onClick={() => jobsQuery.refetch()}>
                  Retry connection
                </Button>
              }
            />
          ) : jobs.length === 0 ? (
            <EmptyState
              title="No matching opportunities found"
              description="No active roles matched your search filter or the database has not been seeded yet."
              action={
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSearch("");
                    setOpportunityType("ALL");
                  }}
                >
                  Clear filters
                </Button>
              }
            />
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              {jobs.map((job) => (
                <OpportunityCard
                  key={job.id}
                  job={job}
                  onInspect={setInspectedJob}
                />
              ))}
            </div>
          )}
        </div>
      ) : null}

      {activeSection === "eligibility" ? (
        <div className="max-w-2xl space-y-6">
          <div>
            <Badge variant="neutral" className="mb-2">
              Phase 1 UI Preview
            </Badge>
            <h1 className="font-display text-2xl font-bold text-ink">
              Student Eligibility Profile Preview
            </h1>
            <p className="mt-1 text-sm text-ink-secondary">
              Demonstrates the academic inputs modeled in Prisma{" "}
              <code className="font-mono text-xs text-ink">StudentProfile</code>.
              Full profile authentication and persistence arrive in Phase 2.
            </p>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Academic & Batch Details</CardTitle>
              <CardDescription>
                Used to filter internships and fresher roles accurately.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-3">
                <Input
                  label="Branch"
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  hint="e.g. CSE, ECE, IT"
                />
                <Input
                  label="Graduation Year"
                  value={gradYear}
                  onChange={(e) => setGradYear(e.target.value)}
                  hint="e.g. 2026, 2027"
                />
                <Input
                  label="Current CGPA"
                  value={cgpa}
                  onChange={(e) => setCgpa(e.target.value)}
                  hint="10-point scale"
                />
              </div>

              <div className="flex justify-end pt-2">
                <Button
                  variant="primary"
                  onClick={() =>
                    notify({
                      title: "Preview check simulated",
                      description: `Checked sample criteria for ${branch.toUpperCase()} (${gradYear}) with CGPA ${cgpa}.`,
                      variant: "info"
                    })
                  }
                >
                  Test Toast & Preview Check
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {activeSection === "applications" ? (
        <div className="max-w-2xl space-y-6">
          <div>
            <Badge variant="neutral" className="mb-2">
              Phase 1 Preview
            </Badge>
            <h1 className="font-display text-2xl font-bold text-ink">
              Assisted Application Queue
            </h1>
            <p className="mt-1 text-sm text-ink-secondary">
              Likely never auto-applies behind your back. You inspect each
              checklist and submit directly on the employer portal.
            </p>
          </div>

          <EmptyState
            icon={<CheckCircle2 className="h-5 w-5 text-accent" />}
            title="Review workflows live inside Discover Roles"
            description="Open any opportunity card in Discover Roles and click Review & Apply to walk through the assisted application modal."
            action={
              <Button
                variant="primary"
                size="sm"
                onClick={() => setActiveSection("discover")}
              >
                Go to Discover Roles
              </Button>
            }
          />
        </div>
      ) : null}

      {activeSection === "alerts" ? (
        <div className="max-w-2xl space-y-6">
          <div>
            <Badge variant="neutral" className="mb-2">
              Planned for Phase 2
            </Badge>
            <h1 className="font-display text-2xl font-bold text-ink">
              Real-Time Alerts & Digests
            </h1>
            <p className="mt-1 text-sm text-ink-secondary">
              Notification models, Redis + BullMQ queues, and Socket.IO transport
              are scaffolded in Phase 1. User alert rules will be enabled in
              Phase 2.
            </p>
          </div>

          <EmptyState
            title="Alert rules are not yet activated"
            description="Once user authentication and ingestion workers are enabled in Phase 2, matching roles and deadline reminders will appear here."
          />
        </div>
      ) : null}

      {activeSection === "system" ? (
        <div className="max-w-3xl space-y-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-ink">
                Platform Foundation Health
              </h1>
              <p className="mt-1 text-sm text-ink-secondary">
                Live status from <code className="font-mono text-xs">/api/health</code>{" "}
                and Socket.IO realtime server.
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => healthQuery.refetch()}
              isLoading={healthQuery.isFetching}
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            >
              Re-check
            </Button>
          </div>

          {healthQuery.isLoading ? (
            <LoadingState label="Checking API, PostgreSQL, and Redis health..." />
          ) : healthQuery.isError || !healthQuery.data ? (
            <EmptyState
              title="Backend API unreachable"
              description="Start the Express server on port 4000 to verify live PostgreSQL, Redis, and Socket.IO health."
              action={
                <Button variant="primary" size="sm" onClick={() => healthQuery.refetch()}>
                  Retry check
                </Button>
              }
            />
          ) : (
            <div className="grid gap-4 sm:grid-cols-3">
              <Card>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <Database className="h-4 w-4 text-accent" />
                    <Badge
                      variant={
                        healthQuery.data.checks.database.status === "up"
                          ? "success"
                          : "danger"
                      }
                    >
                      {healthQuery.data.checks.database.status}
                    </Badge>
                  </div>
                  <CardTitle className="mt-2">PostgreSQL</CardTitle>
                  <CardDescription>
                    Prisma ORM connectivity
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <p className="font-mono text-xs text-ink-secondary">
                    Latency:{" "}
                    {healthQuery.data.checks.database.latencyMs ?? "--"} ms
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <Activity className="h-4 w-4 text-accent" />
                    <Badge
                      variant={
                        healthQuery.data.checks.redis.status === "up"
                          ? "success"
                          : "warning"
                      }
                    >
                      {healthQuery.data.checks.redis.status}
                    </Badge>
                  </div>
                  <CardTitle className="mt-2">Redis & BullMQ</CardTitle>
                  <CardDescription>
                    Background queue broker
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <p className="font-mono text-xs text-ink-secondary">
                    Latency: {healthQuery.data.checks.redis.latencyMs ?? "--"} ms
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <Radio className="h-4 w-4 text-accent" />
                    <Badge variant={socketConnected ? "success" : "warning"}>
                      {socketConnected ? "connected" : "disconnected"}
                    </Badge>
                  </div>
                  <CardTitle className="mt-2">Socket.IO</CardTitle>
                  <CardDescription>
                    Real-time notification channel
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <p className="font-mono text-xs text-ink-secondary">
                    API: {healthQuery.data.apiVersion} · {healthQuery.data.environment}
                  </p>
                </CardContent>
              </Card>
            </div>
          )}
        </div>
      ) : null}

      <OpportunityDetailModal
        job={inspectedJob}
        onClose={() => setInspectedJob(null)}
      />
    </AppShell>
  );
}

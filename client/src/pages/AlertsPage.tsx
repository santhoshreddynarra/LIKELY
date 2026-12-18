import { useEffect, useState, type FormEvent } from "react";
import type {
  NotificationChannel,
  SavedSearchFilters,
  SavedSearchSummary
} from "@likely/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  BookmarkCheck,
  CheckCheck,
  CheckCircle2,
  ExternalLink,
  Mail,
  MessageSquare,
  Radio,
  Save,
  Trash2
} from "lucide-react";
import { Link } from "react-router-dom";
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
import { Input } from "@/components/ui/Input";
import { LoadingState } from "@/components/ui/LoadingState";
import { useToast } from "@/components/ui/Toast";
import { useAuth } from "@/features/auth/AuthContext";
import { EligibilityBadge } from "@/features/matching/EligibilityBadge";
import { GRAD_YEAR_OPTIONS } from "@/features/onboarding/options";
import {
  deleteSavedSearch,
  extractApiErrorMessage,
  fetchAlertPreferences,
  fetchNotifications,
  fetchSavedSearches,
  markAllNotificationsRead,
  markNotificationRead,
  updateAlertPreferences,
  updateSavedSearch
} from "@/lib/api";
import { cn } from "@/lib/cn";

function buildJobsQueryString(filters: SavedSearchFilters): string {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(filters)) {
    if (v !== undefined && v !== null && v !== "") {
      params.set(k, String(v));
    }
  }
  const qs = params.toString();
  return qs ? `/jobs?${qs}` : "/jobs";
}

function summarizeFilters(search: SavedSearchSummary): string[] {
  const f = search.queryFilters;
  const parts: string[] = [];
  if (f.search) parts.push(`Query: "${f.search}"`);
  if (f.opportunityType) parts.push(f.opportunityType);
  if (f.workMode) parts.push(f.workMode);
  if (f.gradYear) parts.push(`Batch ${f.gradYear}`);
  if (search.gradYears.length > 0 && !f.gradYear) {
    parts.push(`Batches: ${search.gradYears.join(", ")}`);
  }
  if (f.degree) parts.push(f.degree);
  if (f.branch) parts.push(f.branch);
  if (f.location) parts.push(f.location);
  if (f.skills) parts.push(`Skills: ${f.skills}`);
  if (f.minStipendInr) parts.push(`>= ₹${f.minStipendInr}/mo`);
  if (search.minMatchScore !== null) parts.push(`>= ${search.minMatchScore}% match`);
  return parts;
}

const CHANNEL_LABEL: Record<NotificationChannel, string> = {
  IN_APP: "In-App",
  EMAIL: "Email",
  TELEGRAM: "Telegram"
};

export function AlertsPage() {
  const queryClient = useQueryClient();
  const { refreshAccount } = useAuth();
  const { notify } = useToast();

  const [unreadOnly, setUnreadOnly] = useState(false);

  const notificationsQuery = useQuery({
    queryKey: ["notifications", "list", unreadOnly],
    queryFn: () => fetchNotifications({ limit: 30, unreadOnly })
  });

  const preferencesQuery = useQuery({
    queryKey: ["alert-preferences"],
    queryFn: fetchAlertPreferences
  });

  const savedSearchesQuery = useQuery({
    queryKey: ["saved-searches"],
    queryFn: fetchSavedSearches
  });

  // Alert Preferences Form State
  const [realtimeAlertsEnabled, setRealtimeAlertsEnabled] = useState(true);
  const [emailAlertsEnabled, setEmailAlertsEnabled] = useState(true);
  const [digestFrequency, setDigestFrequency] = useState<
    "INSTANT" | "DAILY" | "WEEKLY"
  >("DAILY");
  const [minMatchScore, setMinMatchScore] = useState("65");
  const [alertGradYears, setAlertGradYears] = useState<number[]>([]);
  const [includePossiblyEligible, setIncludePossiblyEligible] = useState(true);
  const [telegramAlertsEnabled, setTelegramAlertsEnabled] = useState(false);
  const [telegramChatId, setTelegramChatId] = useState("");
  const [maxAlertsPerDay, setMaxAlertsPerDay] = useState("10");
  const [prefError, setPrefError] = useState<string | null>(null);

  useEffect(() => {
    const p = preferencesQuery.data;
    if (!p) return;
    setRealtimeAlertsEnabled(p.realtimeAlertsEnabled);
    setEmailAlertsEnabled(p.emailAlertsEnabled);
    setDigestFrequency(
      p.digestFrequency === "INSTANT" || p.digestFrequency === "WEEKLY"
        ? p.digestFrequency
        : "DAILY"
    );
    setMinMatchScore(String(p.minMatchScore));
    setAlertGradYears(p.alertGradYears);
    setIncludePossiblyEligible(p.includePossiblyEligibleAlerts);
    setTelegramAlertsEnabled(p.telegramAlertsEnabled);
    setTelegramChatId(p.telegramChatId ?? "");
    setMaxAlertsPerDay(String(p.maxAlertsPerDay));
  }, [preferencesQuery.data]);

  const markReadMutation = useMutation({
    mutationFn: (id: string) => markNotificationRead(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    }
  });

  const markAllReadMutation = useMutation({
    mutationFn: () => markAllNotificationsRead(),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
      notify({
        title: "Marked notifications as read",
        description: `${res.markedCount} alert(s) marked read.`,
        variant: "info"
      });
    }
  });

  const savePreferencesMutation = useMutation({
    mutationFn: (payload: Parameters<typeof updateAlertPreferences>[0]) =>
      updateAlertPreferences(payload),
    onSuccess: async () => {
      setPrefError(null);
      void queryClient.invalidateQueries({ queryKey: ["alert-preferences"] });
      await refreshAccount();
      notify({
        title: "Alert preferences saved",
        description: "Channels, thresholds, and anti-spam limits updated.",
        variant: "success"
      });
    },
    onError: (err) => {
      setPrefError(
        extractApiErrorMessage(err, "Could not update alert preferences.")
      );
    }
  });

  const toggleSearchMutation = useMutation({
    mutationFn: ({ id, alertsEnabled }: { id: string; alertsEnabled: boolean }) =>
      updateSavedSearch(id, { alertsEnabled }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["saved-searches"] });
    }
  });

  const deleteSearchMutation = useMutation({
    mutationFn: (id: string) => deleteSavedSearch(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["saved-searches"] });
      notify({ title: "Saved search removed", variant: "info" });
    }
  });

  const toggleGradYear = (year: number) => {
    setAlertGradYears((prev) =>
      prev.includes(year) ? prev.filter((y) => y !== year) : [...prev, year]
    );
  };

  const handleSavePreferences = (event: FormEvent) => {
    event.preventDefault();
    setPrefError(null);

    if (telegramAlertsEnabled && !telegramChatId.trim()) {
      setPrefError(
        "Provide your numeric Telegram Chat ID or @username before enabling Telegram alerts."
      );
      return;
    }

    const scoreNum = Math.min(100, Math.max(0, Number(minMatchScore || 65)));
    const dailyCapNum = Math.min(50, Math.max(1, Number(maxAlertsPerDay || 10)));

    savePreferencesMutation.mutate({
      realtimeAlertsEnabled,
      emailAlertsEnabled,
      digestFrequency,
      minMatchScore: Number.isNaN(scoreNum) ? 65 : scoreNum,
      alertGradYears,
      includePossiblyEligibleAlerts: includePossiblyEligible,
      telegramAlertsEnabled,
      telegramChatId: telegramChatId.trim() || null,
      maxAlertsPerDay: Number.isNaN(dailyCapNum) ? 10 : dailyCapNum
    });
  };

  const notifications = notificationsQuery.data?.data.notifications ?? [];
  const unreadCount = notificationsQuery.data?.data.unreadCount ?? 0;
  const savedSearches = savedSearchesQuery.data ?? [];

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <Navbar />

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <div className="mb-6 flex flex-col justify-between gap-4 border-b border-border pb-6 sm:flex-row sm:items-end">
          <div>
            <Badge variant="accent" className="mb-2">
              Real-Time Opportunity Alerts
            </Badge>
            <h1 className="font-display text-2xl font-bold text-ink sm:text-3xl">
              Notifications, Saved Searches &amp; Alert Channels
            </h1>
            <p className="mt-1 text-sm text-ink-secondary">
              Receive instant alerts for eligible internships and fresher jobs
              matching your graduation year, score threshold, and saved searches.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Badge variant={unreadCount > 0 ? "accent" : "neutral"}>
              {unreadCount} unread
            </Badge>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={unreadCount === 0 || markAllReadMutation.isPending}
              onClick={() => markAllReadMutation.mutate()}
              leftIcon={<CheckCheck className="h-3.5 w-3.5" />}
            >
              Mark all read
            </Button>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left 7 Columns: Notification History */}
          <div className="space-y-6 lg:col-span-7">
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Bell className="h-4 w-4 text-accent" />
                    <CardTitle>Notification History</CardTitle>
                  </div>

                  <div className="inline-flex rounded-lg border border-border bg-canvas p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setUnreadOnly(false)}
                      className={cn(
                        "rounded-md px-3 py-1 font-medium cursor-pointer",
                        !unreadOnly
                          ? "bg-surface text-ink shadow-xs"
                          : "text-ink-secondary"
                      )}
                    >
                      All
                    </button>
                    <button
                      type="button"
                      onClick={() => setUnreadOnly(true)}
                      className={cn(
                        "rounded-md px-3 py-1 font-medium cursor-pointer",
                        unreadOnly
                          ? "bg-surface text-ink shadow-xs"
                          : "text-ink-secondary"
                      )}
                    >
                      Unread only
                    </button>
                  </div>
                </div>
                <CardDescription>
                  Duplicate alerts for the same job are suppressed and capped by your
                  daily anti-spam quota.
                </CardDescription>
              </CardHeader>

              <CardContent>
                {notificationsQuery.isLoading ? (
                  <LoadingState label="Loading alert history..." />
                ) : notifications.length === 0 ? (
                  <EmptyState
                    icon={<Bell className="h-5 w-5" />}
                    title={
                      unreadOnly
                        ? "No unread notifications"
                        : "No job alerts received yet"
                    }
                    description="When newly ingested internships or fresher jobs satisfy your eligibility and threshold settings, they appear here in real time."
                    action={
                      <Link to="/jobs">
                        <Button variant="outline" size="sm">
                          Browse &amp; save job searches
                        </Button>
                      </Link>
                    }
                  />
                ) : (
                  <div className="space-y-3">
                    {notifications.map((notif) => (
                      <div
                        key={notif.id}
                        className={cn(
                          "rounded-xl border p-4 transition-colors",
                          notif.isRead
                            ? "border-border bg-canvas"
                            : "border-accent-border bg-accent-soft/40"
                        )}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              {!notif.isRead ? (
                                <span
                                  aria-label="Unread notification"
                                  className="inline-block h-2 w-2 rounded-full bg-accent"
                                />
                              ) : null}
                              <h3 className="font-display text-sm font-semibold text-ink">
                                {notif.title}
                              </h3>
                            </div>
                            <p className="text-xs leading-relaxed text-ink-secondary">
                              {notif.body}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {notif.eligibilityStatus ? (
                              <EligibilityBadge status={notif.eligibilityStatus} />
                            ) : null}
                            {notif.matchScore !== null ? (
                              <Badge variant="accent">
                                <span className="font-mono">
                                  {notif.matchScore}% match
                                </span>
                              </Badge>
                            ) : null}
                          </div>
                        </div>

                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5 text-[11px]">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {notif.deliveries.map((d) => (
                              <Badge
                                key={d.id}
                                variant={
                                  d.status === "SENT"
                                    ? "success"
                                    : d.status === "FAILED"
                                      ? "danger"
                                      : "neutral"
                                }
                              >
                                {CHANNEL_LABEL[d.channel]}: {d.status}
                              </Badge>
                            ))}
                          </div>

                          <div className="flex items-center gap-2">
                            {!notif.isRead ? (
                              <button
                                type="button"
                                onClick={() => markReadMutation.mutate(notif.id)}
                                className="font-medium text-accent hover:underline cursor-pointer"
                              >
                                Mark read
                              </button>
                            ) : (
                              <span className="text-ink-muted">Read</span>
                            )}

                            {notif.metadata?.jobSlug ? (
                              <Link
                                to={`/jobs/${notif.metadata.jobSlug}`}
                                className="inline-flex items-center gap-1 font-medium text-ink hover:text-accent"
                              >
                                View role
                                <ExternalLink className="h-3 w-3" />
                              </Link>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Saved Job Searches */}
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <BookmarkCheck className="h-4 w-4 text-accent" />
                    <CardTitle>Saved Job Searches ({savedSearches.length})</CardTitle>
                  </div>
                  <Link to="/jobs">
                    <Button variant="outline" size="sm">
                      + New from Jobs
                    </Button>
                  </Link>
                </div>
                <CardDescription>
                  Get notified automatically when newly discovered roles match your
                  saved filter presets.
                </CardDescription>
              </CardHeader>

              <CardContent>
                {savedSearchesQuery.isLoading ? (
                  <LoadingState label="Loading saved searches..." />
                ) : savedSearches.length === 0 ? (
                  <EmptyState
                    icon={<BookmarkCheck className="h-5 w-5" />}
                    title="No saved searches yet"
                    description="Filter roles on the Jobs page (e.g. Python Internships for 2027 batch) and click 'Save search alert'."
                    action={
                      <Link to="/jobs">
                        <Button variant="primary" size="sm">
                          Go to Job Discovery
                        </Button>
                      </Link>
                    }
                  />
                ) : (
                  <div className="space-y-3">
                    {savedSearches.map((saved) => {
                      const tags = summarizeFilters(saved);
                      return (
                        <div
                          key={saved.id}
                          className="rounded-xl border border-border bg-canvas p-3.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <Link
                                to={buildJobsQueryString(saved.queryFilters)}
                                className="font-display text-sm font-semibold text-ink hover:text-accent"
                              >
                                {saved.name}
                              </Link>
                              <div className="mt-1 flex flex-wrap gap-1">
                                {tags.length > 0 ? (
                                  tags.map((t) => (
                                    <Badge key={t} variant="neutral">
                                      {t}
                                    </Badge>
                                  ))
                                ) : (
                                  <Badge variant="neutral">All active roles</Badge>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              <Button
                                type="button"
                                size="sm"
                                variant={saved.alertsEnabled ? "secondary" : "outline"}
                                onClick={() =>
                                  toggleSearchMutation.mutate({
                                    id: saved.id,
                                    alertsEnabled: !saved.alertsEnabled
                                  })
                                }
                              >
                                {saved.alertsEnabled ? "Alerts On" : "Paused"}
                              </Button>

                              <button
                                type="button"
                                aria-label={`Delete ${saved.name}`}
                                onClick={() =>
                                  deleteSearchMutation.mutate(saved.id)
                                }
                                className="rounded-lg p-1.5 text-ink-muted hover:bg-danger-soft hover:text-danger cursor-pointer"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Right 5 Columns: Alert Channels & Threshold Preferences */}
          <div className="lg:col-span-5">
            <Card>
              <CardHeader>
                <CardTitle>Alert Preferences &amp; Channels</CardTitle>
                <CardDescription>
                  Control delivery channels, Telegram opt-in, graduation batch,
                  and anti-spam score thresholds.
                </CardDescription>
              </CardHeader>

              <CardContent>
                <form
                  onSubmit={handleSavePreferences}
                  noValidate
                  className="space-y-5"
                >
                  {prefError ? (
                    <div
                      role="alert"
                      className="rounded-lg border border-red-200 bg-danger-soft px-3 py-2 text-xs font-medium text-danger"
                    >
                      {prefError}
                    </div>
                  ) : null}

                  <div className="space-y-2.5">
                    <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border bg-canvas p-3 text-xs">
                      <input
                        type="checkbox"
                        checked={realtimeAlertsEnabled}
                        onChange={(e) =>
                          setRealtimeAlertsEnabled(e.target.checked)
                        }
                        className="mt-0.5 h-3.5 w-3.5 accent-accent"
                      />
                      <div>
                        <span className="flex items-center gap-1.5 font-semibold text-ink">
                          <Radio className="h-3.5 w-3.5 text-accent" />
                          Real-time Socket.IO in-app notifications
                        </span>
                        <span className="mt-0.5 block text-ink-secondary">
                          Push live toast &amp; inbox updates as soon as new
                          opportunities are ingested.
                        </span>
                      </div>
                    </label>

                    <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border bg-canvas p-3 text-xs">
                      <input
                        type="checkbox"
                        checked={emailAlertsEnabled}
                        onChange={(e) =>
                          setEmailAlertsEnabled(e.target.checked)
                        }
                        className="mt-0.5 h-3.5 w-3.5 accent-accent"
                      />
                      <div>
                        <span className="flex items-center gap-1.5 font-semibold text-ink">
                          <Mail className="h-3.5 w-3.5 text-accent" />
                          Email notifications
                        </span>
                        <span className="mt-0.5 block text-ink-secondary">
                          Send curated opportunity matches with eligibility summary
                          to your registered email.
                        </span>
                      </div>
                    </label>
                  </div>

                  {/* Explicit Telegram Opt-In */}
                  <div className="space-y-3 rounded-xl border border-accent-border bg-accent-soft/30 p-3.5">
                    <label className="flex cursor-pointer items-start gap-2.5 text-xs">
                      <input
                        type="checkbox"
                        checked={telegramAlertsEnabled}
                        onChange={(e) =>
                          setTelegramAlertsEnabled(e.target.checked)
                        }
                        className="mt-0.5 h-3.5 w-3.5 accent-accent"
                      />
                      <div>
                        <span className="flex items-center gap-1.5 font-semibold text-ink">
                          <MessageSquare className="h-3.5 w-3.5 text-accent" />
                          Telegram bot alerts (explicit opt-in)
                        </span>
                        <span className="mt-0.5 block text-ink-secondary">
                          Only sent when opted in with your Telegram Chat ID.
                        </span>
                      </div>
                    </label>

                    <Input
                      label="Telegram Chat ID"
                      placeholder="e.g. 998877665 or @username"
                      value={telegramChatId}
                      onChange={(e) => setTelegramChatId(e.target.value)}
                      hint="Message the bot /start first so Telegram allows delivery."
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <Input
                      label="Minimum match score (%)"
                      type="number"
                      min="0"
                      max="100"
                      value={minMatchScore}
                      onChange={(e) => setMinMatchScore(e.target.value)}
                    />
                    <Input
                      label="Max alerts per day"
                      type="number"
                      min="1"
                      max="50"
                      value={maxAlertsPerDay}
                      onChange={(e) => setMaxAlertsPerDay(e.target.value)}
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="alert-digest-frequency"
                      className="mb-1.5 block text-xs font-medium text-ink"
                    >
                      Email cadence preference
                    </label>
                    <select
                      id="alert-digest-frequency"
                      value={digestFrequency}
                      onChange={(e) =>
                        setDigestFrequency(
                          e.target.value as "INSTANT" | "DAILY" | "WEEKLY"
                        )
                      }
                      className="h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm text-ink focus:border-accent"
                    >
                      <option value="INSTANT">Instant on discovery</option>
                      <option value="DAILY">Daily summary</option>
                      <option value="WEEKLY">Weekly digest</option>
                    </select>
                  </div>

                  <div>
                    <p className="mb-2 text-xs font-medium text-ink">
                      Graduation-year-specific alerts (optional)
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {GRAD_YEAR_OPTIONS.map((yr) => {
                        const selected = alertGradYears.includes(yr);
                        return (
                          <button
                            key={yr}
                            type="button"
                            onClick={() => toggleGradYear(yr)}
                            aria-pressed={selected}
                            className={cn(
                              "inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-mono font-medium cursor-pointer transition-colors",
                              selected
                                ? "border-accent bg-accent-soft text-accent"
                                : "border-border bg-canvas text-ink-secondary hover:border-border-strong"
                            )}
                          >
                            {selected ? (
                              <CheckCircle2 className="h-3 w-3" />
                            ) : null}
                            {yr}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <label className="flex cursor-pointer items-center gap-2 text-xs text-ink-secondary">
                    <input
                      type="checkbox"
                      checked={includePossiblyEligible}
                      onChange={(e) =>
                        setIncludePossiblyEligible(e.target.checked)
                      }
                      className="h-3.5 w-3.5 accent-accent"
                    />
                    <span>
                      Include Possibly eligible roles when score meets threshold
                    </span>
                  </label>

                  <Button
                    type="submit"
                    variant="primary"
                    size="md"
                    isLoading={savePreferencesMutation.isPending}
                    className="w-full"
                    leftIcon={<Save className="h-4 w-4" />}
                  >
                    Save Alert Preferences
                  </Button>
                </form>
              </CardContent>
            </Card>
          </div>
        </div>
      </main>
    </div>
  );
}

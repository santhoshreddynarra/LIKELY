import { useEffect, useState, type FormEvent } from "react";
import type {
  ApplicationQuestionDraft,
  ApplicationStatus,
  ApplicationSummary
} from "@likely/shared";
import {
  resolveJobExternalApplicationUrl,
  sanitizeExternalJobUrl
} from "@/lib/externalUrl";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  CheckCheck,
  ClipboardCopy,
  Clock,
  ExternalLink,
  FileText,
  Plus,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2
} from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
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
import {
  APPLICATION_STATUS_OPTIONS,
  ApplicationStatusBadge
} from "@/features/applications/ApplicationStatusBadge";
import { EligibilityBadge } from "@/features/matching/EligibilityBadge";
import {
  addCustomApplicationQuestion,
  deleteApplication,
  extractApiErrorMessage,
  fetchApplications,
  updateApplication,
  updateApplicationAnswers
} from "@/lib/api";
import { cn } from "@/lib/cn";

export function ApplicationsPage() {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const { notify } = useToast();

  const statusFilter = (searchParams.get("status") || "") as
    | ""
    | ApplicationStatus;
  const selectedParamId = searchParams.get("selected") || "";

  const [activeAppId, setActiveAppId] = useState<string>(selectedParamId);
  const [draftEdits, setDraftEdits] = useState<Record<string, string>>({});
  const [customPrompt, setCustomPrompt] = useState("");
  const [customRequired, setCustomRequired] = useState(false);

  const [statusInput, setStatusInput] = useState<ApplicationStatus>("INTERESTED");
  const [notesInput, setNotesInput] = useState("");
  const [statusNoteInput, setStatusNoteInput] = useState("");
  const [manualConfirmChecked, setManualConfirmChecked] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const appsQuery = useQuery({
    queryKey: ["applications", statusFilter],
    queryFn: () => fetchApplications(statusFilter || undefined)
  });

  const applications = appsQuery.data?.applications ?? [];
  const countsByStatus = appsQuery.data?.countsByStatus;

  const activeApp: ApplicationSummary | null =
    applications.find((a) => a.id === activeAppId) ??
    applications.find((a) => a.id === selectedParamId) ??
    applications[0] ??
    null;

  useEffect(() => {
    if (selectedParamId && selectedParamId !== activeAppId) {
      setActiveAppId(selectedParamId);
    }
  }, [selectedParamId]);

  useEffect(() => {
    if (!activeApp) return;
    if (activeAppId !== activeApp.id) {
      setActiveAppId(activeApp.id);
    }
    const map: Record<string, string> = {};
    for (const q of activeApp.questions) {
      map[q.id] = q.answer;
    }
    setDraftEdits(map);
    setStatusInput(activeApp.status);
    setNotesInput(activeApp.notes ?? "");
    setStatusNoteInput("");
    setManualConfirmChecked(activeApp.allAnswersApproved);
  }, [
    activeApp?.id,
    activeApp?.updatedAt,
    activeApp?.allAnswersApproved,
    activeApp?.questions.length
  ]);

  const updateAnswersMutation = useMutation({
    mutationFn: ({
      id,
      payload
    }: {
      id: string;
      payload: Parameters<typeof updateApplicationAnswers>[1];
    }) => updateApplicationAnswers(id, payload),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: ["applications"] });
      notify({
        title: updated.allAnswersApproved
          ? "All answers approved"
          : "Draft answers updated",
        variant: "success"
      });
    },
    onError: (err) => {
      notify({
        title: "Could not save draft answers",
        description: extractApiErrorMessage(err),
        variant: "error"
      });
    }
  });

  const addQuestionMutation = useMutation({
    mutationFn: ({
      id,
      prompt,
      required
    }: {
      id: string;
      prompt: string;
      required: boolean;
    }) => addCustomApplicationQuestion(id, { prompt, required, type: "TEXTAREA" }),
    onSuccess: () => {
      setCustomPrompt("");
      setCustomRequired(false);
      void queryClient.invalidateQueries({ queryKey: ["applications"] });
      notify({
        title: "Custom question added",
        description: "Draft answer generated from your verified profile & resume.",
        variant: "success"
      });
    }
  });

  const updateAppMutation = useMutation({
    mutationFn: ({
      id,
      payload
    }: {
      id: string;
      payload: Parameters<typeof updateApplication>[1];
    }) => updateApplication(id, payload),
    onSuccess: () => {
      setStatusNoteInput("");
      void queryClient.invalidateQueries({ queryKey: ["applications"] });
      notify({
        title: "Application tracker updated",
        variant: "success"
      });
    },
    onError: (err) => {
      notify({
        title: "Update blocked",
        description: extractApiErrorMessage(err),
        variant: "error"
      });
    }
  });

  const deleteAppMutation = useMutation({
    mutationFn: (id: string) => deleteApplication(id),
    onSuccess: (res) => {
      if (activeAppId === res.id) {
        setActiveAppId("");
      }
      void queryClient.invalidateQueries({ queryKey: ["applications"] });
      notify({ title: "Application removed from tracker", variant: "info" });
    }
  });

  const handleCopyText = async (key: string, value: string, label: string) => {
    try {
      await navigator.clipboard?.writeText(value);
      setCopiedId(key);
      setTimeout(() => setCopiedId(null), 1500);
      notify({
        title: "Copied to clipboard",
        description: label,
        variant: "info"
      });
    } catch {
      notify({
        title: "Copy failed",
        description: "Select and copy the text manually.",
        variant: "warning"
      });
    }
  };

  const handleSaveSingleAnswer = (q: ApplicationQuestionDraft, approveNext?: boolean) => {
    if (!activeApp) return;
    updateAnswersMutation.mutate({
      id: activeApp.id,
      payload: {
        answers: [
          {
            questionId: q.id,
            answer: draftEdits[q.id] ?? q.answer,
            ...(approveNext !== undefined ? { approved: approveNext } : {})
          }
        ]
      }
    });
  };

  const handleSaveTracking = (event: FormEvent) => {
    event.preventDefault();
    if (!activeApp) return;

    updateAppMutation.mutate({
      id: activeApp.id,
      payload: {
        status: statusInput,
        notes: notesInput.trim() || null,
        statusNote: statusNoteInput.trim() || undefined,
        confirmManualSubmission: manualConfirmChecked
      }
    });
  };

  const handleOpenPortal = () => {
    if (!activeApp) return;
    const portalTarget =
      sanitizeExternalJobUrl(
        activeApp.autofill?.prefillUrl ?? activeApp.externalApplyUrl
      ) ?? resolveJobExternalApplicationUrl(activeApp.job).url;

    if (!portalTarget) {
      notify({
        title: "Application link unavailable",
        description:
          "No verified external application URL is available for this listing.",
        variant: "warning"
      });
      return;
    }

    updateAppMutation.mutate({
      id: activeApp.id,
      payload: { recordPortalOpen: true }
    });
    if (typeof window !== "undefined" && typeof window.open === "function") {
      try {
        window.open(portalTarget, "_blank", "noopener,noreferrer");
      } catch {
        // Non-browser test env
      }
    }
  };

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <Navbar />

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <div className="mb-6 flex flex-col justify-between gap-4 border-b border-border pb-6 sm:flex-row sm:items-end">
          <div>
            <Badge variant="accent" className="mb-2">
              Assisted Application Workspace
            </Badge>
            <h1 className="font-display text-2xl font-bold text-ink sm:text-3xl">
              Review, Draft &amp; Track Your Applications
            </h1>
            <p className="mt-1 text-sm text-ink-secondary">
              Likely picks your strongest resume version, drafts concise role-specific
              answers strictly from verified facts, and leaves final submission
              with you.
            </p>
          </div>

          <Link to="/jobs">
            <Button variant="outline" size="sm">
              Discover More Roles
            </Button>
          </Link>
        </div>

        {/* Status Filter Strip */}
        <div className="mb-6 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setSearchParams(new URLSearchParams())}
            className={cn(
              "rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors",
              statusFilter === ""
                ? "border-accent bg-accent-soft text-accent"
                : "border-border bg-surface text-ink-secondary hover:text-ink"
            )}
          >
            All (
            {countsByStatus
              ? Object.values(countsByStatus).reduce((a, b) => a + b, 0)
              : applications.length}
            )
          </button>

          {APPLICATION_STATUS_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setSearchParams({ status: opt.value })}
              className={cn(
                "rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors",
                statusFilter === opt.value
                  ? "border-accent bg-accent-soft text-accent"
                  : "border-border bg-surface text-ink-secondary hover:text-ink"
              )}
            >
              {opt.label} ({countsByStatus?.[opt.value] ?? 0})
            </button>
          ))}
        </div>

        {appsQuery.isLoading ? (
          <LoadingState label="Loading application workspaces..." />
        ) : applications.length === 0 ? (
          <EmptyState
            icon={<Send className="h-5 w-5" />}
            title="No assisted applications yet"
            description="Open any role on the Jobs page and click 'Prepare Assisted Application' to choose the best resume, draft answers, and track status history."
            action={
              <Link to="/jobs">
                <Button variant="primary" size="sm">
                  Browse Opportunities
                </Button>
              </Link>
            }
          />
        ) : (
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Left Sidebar: Tracked Applications */}
            <aside className="space-y-2.5 lg:col-span-4">
              {applications.map((item) => {
                const isSelected = activeApp?.id === item.id;
                const approvedCount = item.questions.filter((q) => q.approved).length;
                return (
                  <div
                    key={item.id}
                    className={cn(
                      "rounded-xl border p-3.5 transition-colors",
                      isSelected
                        ? "border-accent-border bg-accent-soft/45"
                        : "border-border bg-surface"
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveAppId(item.id)}
                        className="flex-1 text-left cursor-pointer"
                      >
                        <p className="text-xs font-medium text-ink-muted">
                          {item.job.company.name}
                        </p>
                        <p className="mt-0.5 font-display text-sm font-semibold text-ink">
                          {item.job.title}
                        </p>
                      </button>

                      <button
                        type="button"
                        aria-label={`Remove application ${item.job.title}`}
                        onClick={() => deleteAppMutation.mutate(item.id)}
                        className="rounded p-1 text-ink-muted hover:bg-danger-soft hover:text-danger cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2 text-[11px]">
                      <ApplicationStatusBadge status={item.status} />
                      <span className="font-mono text-ink-muted">
                        {approvedCount}/{item.questions.length} approved
                      </span>
                    </div>
                  </div>
                );
              })}
            </aside>

            {/* Right Main Panel */}
            {activeApp ? (
              <div className="space-y-6 lg:col-span-8">
                {/* Safety & Portal Compatibility Card */}
                <Card className="border-accent-border bg-surface">
                  <CardHeader>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <ApplicationStatusBadge status={activeApp.status} />
                          <Badge variant="neutral">
                            {activeApp.portalSupportLevel}
                          </Badge>
                        </div>
                        <CardTitle className="mt-2 text-lg">
                          {activeApp.job.title} · {activeApp.job.company.name}
                        </CardTitle>
                        <CardDescription className="mt-1">
                          {activeApp.portalCompatibilityNote}
                        </CardDescription>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          onClick={handleOpenPortal}
                          rightIcon={<ExternalLink className="h-3.5 w-3.5" />}
                        >
                          Open Official Portal
                        </Button>
                      </div>
                    </div>

                    <div
                      role="note"
                      className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-warning-soft/70 p-3 text-xs text-warning"
                    >
                      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>
                        Likely never submits applications automatically and does not
                        bypass CAPTCHA or portal logins. Review and approve every answer,
                        then submit manually.
                      </span>
                    </div>
                  </CardHeader>
                </Card>

                {/* 1. Resume Version Selection */}
                <Card>
                  <CardHeader>
                    <div className="flex items-center gap-2">
                      <FileText className="h-4 w-4 text-accent" />
                      <CardTitle>1. Selected Resume Version</CardTitle>
                    </div>
                    <CardDescription>
                      Ranked across your uploaded resumes using role match score and hard
                      eligibility fit.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    {activeApp.resumeCandidates.length === 0 ? (
                      <p className="text-xs text-ink-muted">
                        No parsed resumes uploaded yet.{" "}
                        <Link to="/resumes" className="text-accent hover:underline">
                          Upload a resume
                        </Link>
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {activeApp.resumeCandidates.map((cand) => {
                          const isSelected = activeApp.resumeId === cand.resumeId;
                          const isRecommended =
                            activeApp.recommendedResumeId === cand.resumeId;
                          return (
                            <div
                              key={cand.resumeId}
                              className={cn(
                                "flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 text-xs",
                                isSelected
                                  ? "border-accent-border bg-accent-soft/40"
                                  : "border-border bg-canvas"
                              )}
                            >
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-semibold text-ink">
                                    {cand.title}
                                  </span>
                                  {isRecommended ? (
                                    <Badge variant="accent">Best Fit</Badge>
                                  ) : null}
                                  <EligibilityBadge status={cand.eligibilityStatus} />
                                  <span className="font-mono font-semibold text-accent">
                                    {cand.matchScore}% match
                                  </span>
                                </div>
                                <p className="text-ink-secondary">{cand.reason}</p>
                              </div>

                              <Button
                                type="button"
                                size="sm"
                                variant={isSelected ? "secondary" : "outline"}
                                disabled={isSelected || updateAppMutation.isPending}
                                onClick={() =>
                                  updateAppMutation.mutate({
                                    id: activeApp.id,
                                    payload: { resumeId: cand.resumeId }
                                  })
                                }
                              >
                                {isSelected ? "Selected" : "Use Version"}
                              </Button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </CardContent>
                </Card>

                {/* 2. Questions & Editable Draft Answers */}
                <Card>
                  <CardHeader>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <Sparkles className="h-4 w-4 text-accent" />
                          <CardTitle>
                            2. Review, Edit &amp; Approve Answers ({activeApp.questions.length})
                          </CardTitle>
                        </div>
                        <CardDescription>
                          Drafts use only verified profile and resume facts. Unapproved edits
                          must be confirmed before submitting.
                        </CardDescription>
                      </div>

                      <Button
                        type="button"
                        size="sm"
                        variant={activeApp.allAnswersApproved ? "secondary" : "primary"}
                        disabled={
                          activeApp.questions.length === 0 ||
                          activeApp.allAnswersApproved ||
                          updateAnswersMutation.isPending
                        }
                        onClick={() =>
                          updateAnswersMutation.mutate({
                            id: activeApp.id,
                            payload: {
                              answers: activeApp.questions.map((q) => ({
                                questionId: q.id,
                                answer: draftEdits[q.id] ?? q.answer,
                                approved: true
                              })),
                              approveAll: true
                            }
                          })
                        }
                        leftIcon={<CheckCheck className="h-3.5 w-3.5" />}
                      >
                        {activeApp.allAnswersApproved
                          ? "All Answers Approved"
                          : "Approve All Answers"}
                      </Button>
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-4">
                    {activeApp.questions.map((q) => {
                      const val = draftEdits[q.id] ?? q.answer;
                      return (
                        <div
                          key={q.id}
                          className={cn(
                            "space-y-2.5 rounded-xl border p-4",
                            q.approved
                              ? "border-emerald-200 bg-success-soft/30"
                              : "border-border bg-canvas"
                          )}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <p className="text-xs font-semibold text-ink">
                                {q.prompt}
                              </p>
                              <div className="mt-1 flex flex-wrap gap-1.5 text-[10px]">
                                <Badge variant="neutral">{q.source}</Badge>
                                {q.required ? (
                                  <Badge variant="warning">Required</Badge>
                                ) : null}
                                {q.editedByUser ? (
                                  <Badge variant="accent">Edited</Badge>
                                ) : null}
                                <Badge variant={q.approved ? "success" : "neutral"}>
                                  {q.approved ? "Approved" : "Needs approval"}
                                </Badge>
                              </div>
                            </div>

                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                void handleCopyText(q.id, val, q.prompt)
                              }
                              leftIcon={
                                copiedId === q.id ? (
                                  <Check className="h-3.5 w-3.5 text-success" />
                                ) : (
                                  <ClipboardCopy className="h-3.5 w-3.5" />
                                )
                              }
                            >
                              {copiedId === q.id ? "Copied" : "Copy"}
                            </Button>
                          </div>

                          <textarea
                            rows={q.type === "TEXTAREA" ? 3 : 2}
                            aria-label={`Draft answer for ${q.prompt}`}
                            value={val}
                            onChange={(e) =>
                              setDraftEdits((prev) => ({
                                ...prev,
                                [q.id]: e.target.value
                              }))
                            }
                            placeholder="Write or refine your response here..."
                            className="w-full rounded-lg border border-border-strong bg-surface p-2.5 text-xs text-ink focus:border-accent"
                          />

                          {(q.usedFacts.length > 0 || q.missingFacts.length > 0) && (
                            <div className="flex flex-wrap gap-3 text-[11px] text-ink-muted">
                              {q.usedFacts.length > 0 ? (
                                <span>
                                  Facts used:{" "}
                                  <strong className="font-medium text-ink">
                                    {q.usedFacts.join(" · ")}
                                  </strong>
                                </span>
                              ) : null}
                              {q.missingFacts.length > 0 ? (
                                <span className="text-warning">
                                  Missing profile details:{" "}
                                  {q.missingFacts.join(", ")}
                                </span>
                              ) : null}
                            </div>
                          )}

                          <div className="flex flex-wrap items-center justify-end gap-2">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => handleSaveSingleAnswer(q)}
                            >
                              Save Draft
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant={q.approved ? "secondary" : "primary"}
                              onClick={() => handleSaveSingleAnswer(q, !q.approved)}
                            >
                              {q.approved ? "Unapprove" : "Confirm & Approve"}
                            </Button>
                          </div>
                        </div>
                      );
                    })}

                    {/* Add Custom Portal Question */}
                    <div className="rounded-xl border border-dashed border-border-strong bg-surface-muted/40 p-4 space-y-3">
                      <p className="text-xs font-semibold text-ink">
                        Paste a custom application question from the portal
                      </p>
                      <div className="flex flex-wrap items-end gap-2">
                        <div className="min-w-[220px] flex-1">
                          <Input
                            label="Custom portal question"
                            placeholder="e.g. Describe a challenging backend bug you solved"
                            value={customPrompt}
                            onChange={(e) => setCustomPrompt(e.target.value)}
                          />
                        </div>
                        <Button
                          type="button"
                          size="md"
                          variant="outline"
                          disabled={
                            customPrompt.trim().length < 3 ||
                            addQuestionMutation.isPending
                          }
                          onClick={() =>
                            addQuestionMutation.mutate({
                              id: activeApp.id,
                              prompt: customPrompt.trim(),
                              required: customRequired
                            })
                          }
                          leftIcon={<Plus className="h-3.5 w-3.5" />}
                        >
                          Add &amp; Draft Answer
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                {/* 3. Safe Autofill Assistant */}
                {activeApp.autofill ? (
                  <Card>
                    <CardHeader>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <CardTitle>3. Portal Autofill Mapping</CardTitle>
                          <CardDescription>
                            {activeApp.autofill.compatibilityNotice}
                          </CardDescription>
                        </div>

                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              void handleCopyText(
                                "autofill-json",
                                JSON.stringify(
                                  activeApp.autofill!.fieldMappings,
                                  null,
                                  2
                                ),
                                "Structured autofill fields JSON"
                              )
                            }
                            leftIcon={<ClipboardCopy className="h-3.5 w-3.5" />}
                          >
                            Copy Autofill JSON
                          </Button>
                          {activeApp.autofill.prefillUrl ? (
                            <a
                              href={activeApp.autofill.prefillUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                rightIcon={<ExternalLink className="h-3.5 w-3.5" />}
                              >
                                Open Prefilled Lever Form
                              </Button>
                            </a>
                          ) : null}
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent>
                      <p className="text-[11px] text-ink-muted">
                        {activeApp.autofill.safetyGuarantee}
                      </p>
                    </CardContent>
                  </Card>
                ) : null}

                {/* 4. Status Tracking & History Timeline */}
                <Card>
                  <CardHeader>
                    <div className="flex items-center gap-2">
                      <Clock className="h-4 w-4 text-accent" />
                      <CardTitle>4. Status Tracking &amp; History</CardTitle>
                    </div>
                    <CardDescription>
                      Update your progress across all 8 milestones. Every change is logged
                      with timestamps.
                    </CardDescription>
                  </CardHeader>

                  <CardContent className="space-y-5">
                    <form onSubmit={handleSaveTracking} className="space-y-4">
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor="app-status-select"
                            className="mb-1.5 block text-xs font-medium text-ink"
                          >
                            Application status
                          </label>
                          <select
                            id="app-status-select"
                            value={statusInput}
                            onChange={(e) =>
                              setStatusInput(e.target.value as ApplicationStatus)
                            }
                            className="h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm text-ink focus:border-accent"
                          >
                            {APPLICATION_STATUS_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <Input
                          label="Status update note (optional)"
                          placeholder="e.g. Completed HackerRank OA"
                          value={statusNoteInput}
                          onChange={(e) => setStatusNoteInput(e.target.value)}
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="app-private-notes"
                          className="mb-1.5 block text-xs font-medium text-ink"
                        >
                          Personal application notes
                        </label>
                        <textarea
                          id="app-private-notes"
                          rows={2}
                          value={notesInput}
                          onChange={(e) => setNotesInput(e.target.value)}
                          placeholder="Recruiter contact, interview date, preparation notes..."
                          className="w-full rounded-lg border border-border-strong bg-surface p-2.5 text-xs text-ink focus:border-accent"
                        />
                      </div>

                      <label className="flex cursor-pointer items-center gap-2 text-xs text-ink-secondary">
                        <input
                          type="checkbox"
                          checked={manualConfirmChecked}
                          onChange={(e) =>
                            setManualConfirmChecked(e.target.checked)
                          }
                          className="h-3.5 w-3.5 accent-accent"
                        />
                        <span>
                          I personally reviewed the answers and performed/confirmed
                          submission on the official site
                        </span>
                      </label>

                      <div className="flex justify-end">
                        <Button
                          type="submit"
                          variant="primary"
                          size="md"
                          isLoading={updateAppMutation.isPending}
                        >
                          Save Status &amp; Notes
                        </Button>
                      </div>
                    </form>

                    {/* Timeline */}
                    <div className="border-t border-border pt-4">
                      <p className="mb-2.5 text-xs font-semibold text-ink">
                        Application History ({activeApp.history.length})
                      </p>
                      <ul className="space-y-2 text-xs">
                        {activeApp.history.map((entry) => (
                          <li
                            key={entry.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-canvas px-3 py-2"
                          >
                            <div>
                              <span className="font-mono text-[11px] font-semibold text-accent">
                                {entry.action}
                              </span>
                              <span className="ml-2 text-ink">
                                {entry.note || `Moved to ${entry.nextStatus}`}
                              </span>
                            </div>
                            <span className="font-mono text-[11px] text-ink-muted">
                              {new Date(entry.createdAt).toLocaleString()}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </CardContent>
                </Card>
              </div>
            ) : null}
          </div>
        )}
      </main>
    </div>
  );
}

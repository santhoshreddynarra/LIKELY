import { useMemo, useState } from "react";
import type {
  JobListQuery,
  JobSortOption,
  JobSummary,
  OpportunityType,
  WorkMode
} from "@likely/shared";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BellPlus,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X
} from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Navbar } from "@/components/layout/Navbar";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { JobCardSkeleton } from "@/components/ui/LoadingState";
import { TagInput } from "@/components/ui/TagInput";
import { useToast } from "@/components/ui/Toast";
import { useOptionalAuth } from "@/features/auth/AuthContext";
import {
  BRANCH_OPTIONS,
  DEGREE_OPTIONS,
  GRAD_YEAR_OPTIONS,
  SKILL_SUGGESTIONS
} from "@/features/onboarding/options";
import { OpportunityCard } from "@/features/opportunities/OpportunityCard";
import { OpportunityDetailModal } from "@/features/opportunities/OpportunityDetailModal";
import {
  createSavedSearch,
  fetchJobs,
  saveJob,
  unsaveJob
} from "@/lib/api";
import { cn } from "@/lib/cn";

const PAGE_LIMIT = 10;

export function JobsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [inspectedJob, setInspectedJob] = useState<JobSummary | null>(null);
  const [saveSearchOpen, setSaveSearchOpen] = useState(false);
  const [savedSearchName, setSavedSearchName] = useState("");
  const { notify } = useToast();
  const auth = useOptionalAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const isAuthenticated = Boolean(auth?.isAuthenticated);

  // Derive controlled filter values from URL search params
  const page = Math.max(1, Number(searchParams.get("page") || "1") || 1);
  const search = searchParams.get("search") || "";
  const opportunityType = (searchParams.get("opportunityType") || "") as
    | ""
    | OpportunityType;
  const workMode = (searchParams.get("workMode") || "") as "" | WorkMode;
  const gradYear = searchParams.get("gradYear") || "";
  const degree = searchParams.get("degree") || "";
  const branch = searchParams.get("branch") || "";
  const location = searchParams.get("location") || "";
  const skillsParam = searchParams.get("skills") || "";
  const skillsList = useMemo(
    () =>
      skillsParam
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    [skillsParam]
  );
  const minStipendInr = searchParams.get("minStipendInr") || "";
  const hasCompensation = searchParams.get("hasCompensation") === "true";
  const postedWithinDays = searchParams.get("postedWithinDays") || "";
  const savedOnly = searchParams.get("savedOnly") === "true";
  const sort = ((searchParams.get("sort") || "recent") === "relevance"
    ? "relevance"
    : "recent") as JobSortOption;

  const updateParam = (
    updates: Record<string, string | null | undefined>,
    resetPage = true
  ) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(updates)) {
      if (!value) {
        next.delete(key);
      } else {
        next.set(key, value);
      }
    }
    if (resetPage && !("page" in updates)) {
      next.delete("page");
    }
    setSearchParams(next);
  };

  const resetAllFilters = () => {
    setSearchParams(new URLSearchParams());
  };

  const queryPayload: JobListQuery = {
    page,
    limit: PAGE_LIMIT,
    search: search.trim() || undefined,
    opportunityType: opportunityType || undefined,
    workMode: workMode || undefined,
    gradYear: gradYear ? Number(gradYear) : undefined,
    degree: degree || undefined,
    branch: branch || undefined,
    location: location.trim() || undefined,
    skills: skillsParam || undefined,
    minStipendInr: minStipendInr ? Number(minStipendInr) : undefined,
    hasCompensation: hasCompensation ? true : undefined,
    postedWithinDays: postedWithinDays ? Number(postedWithinDays) : undefined,
    savedOnly: savedOnly && isAuthenticated ? true : undefined,
    sort
  };

  const jobsQuery = useQuery({
    queryKey: ["jobs-discovery", queryPayload],
    queryFn: () => fetchJobs(queryPayload),
    placeholderData: keepPreviousData
  });

  const saveMutation = useMutation({
    mutationFn: async (job: JobSummary) => {
      if (job.isSaved) {
        return unsaveJob(job.id);
      }
      return saveJob(job.id);
    },
    onSuccess: (res, job) => {
      void queryClient.invalidateQueries({ queryKey: ["jobs-discovery"] });
      void queryClient.invalidateQueries({ queryKey: ["saved-jobs"] });
      void queryClient.invalidateQueries({ queryKey: ["job-detail", job.slug] });
      void queryClient.invalidateQueries({ queryKey: ["job-detail", job.id] });
      notify({
        title: res.saved ? "Saved opportunity" : "Removed from saved",
        description: res.saved
          ? `${job.title} added to your saved roles.`
          : `${job.title} removed from saved roles.`,
        variant: "info"
      });
    },
    onError: () => {
      notify({
        title: "Could not update saved role",
        description: "Please try again.",
        variant: "error"
      });
    }
  });

  const saveSearchMutation = useMutation({
    mutationFn: (payload: Parameters<typeof createSavedSearch>[0]) =>
      createSavedSearch(payload),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: ["saved-searches"] });
      setSaveSearchOpen(false);
      setSavedSearchName("");
      notify({
        title: "Saved search alert enabled",
        description: `You'll receive alerts matching "${created.name}".`,
        variant: "success"
      });
    }
  });

  const handleToggleSave = (job: JobSummary) => {
    if (!isAuthenticated) {
      notify({
        title: "Sign in to save opportunities",
        description: "Create or sign in to a student account to bookmark jobs.",
        variant: "info"
      });
      navigate("/login");
      return;
    }
    saveMutation.mutate(job);
  };

  const activeFilterCount = [
    opportunityType,
    workMode,
    gradYear,
    degree,
    branch,
    location,
    skillsParam,
    minStipendInr,
    hasCompensation ? "1" : "",
    postedWithinDays,
    savedOnly ? "1" : ""
  ].filter(Boolean).length;

  const jobs = jobsQuery.data?.data ?? [];
  const meta = jobsQuery.data?.meta ?? {
    page: 1,
    limit: PAGE_LIMIT,
    total: 0,
    totalPages: 1
  };

  const filterFormContent = (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-accent" />
          <h2 className="font-display text-sm font-semibold text-ink">Filters</h2>
          {activeFilterCount > 0 ? (
            <Badge variant="accent">{activeFilterCount}</Badge>
          ) : null}
        </div>
        {activeFilterCount > 0 || search ? (
          <button
            type="button"
            onClick={resetAllFilters}
            className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" />
            Reset
          </button>
        ) : null}
      </div>

      {/* Employment Type */}
      <div>
        <p className="mb-2 text-xs font-medium text-ink">Employment type</p>
        <div className="grid grid-cols-3 gap-1.5">
          {(
            [
              { label: "All", value: "" },
              { label: "Intern", value: "INTERNSHIP" },
              { label: "Full-time", value: "FRESHER_JOB" }
            ] as const
          ).map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => updateParam({ opportunityType: item.value })}
              className={cn(
                "rounded-lg border px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                opportunityType === item.value
                  ? "border-accent bg-accent-soft text-accent"
                  : "border-border bg-surface text-ink-secondary hover:text-ink"
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Work Mode */}
      <div>
        <p className="mb-2 text-xs font-medium text-ink">Work mode</p>
        <div className="grid grid-cols-2 gap-1.5">
          {(
            [
              { label: "Any mode", value: "" },
              { label: "Remote", value: "REMOTE" },
              { label: "Hybrid", value: "HYBRID" },
              { label: "On-site", value: "ONSITE" }
            ] as const
          ).map((mode) => (
            <button
              key={mode.label}
              type="button"
              onClick={() => updateParam({ workMode: mode.value })}
              className={cn(
                "rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                workMode === mode.value
                  ? "border-accent bg-accent-soft text-accent"
                  : "border-border bg-surface text-ink-secondary hover:text-ink"
              )}
            >
              {mode.label}
            </button>
          ))}
        </div>
      </div>

      {/* Graduation Year */}
      <div>
        <label
          htmlFor="filter-grad-year"
          className="mb-1.5 block text-xs font-medium text-ink"
        >
          Graduation year
        </label>
        <select
          id="filter-grad-year"
          value={gradYear}
          onChange={(e) => updateParam({ gradYear: e.target.value })}
          className="h-9 w-full rounded-lg border border-border-strong bg-surface px-3 text-xs text-ink focus:border-accent"
        >
          <option value="">Any graduation year</option>
          {GRAD_YEAR_OPTIONS.map((yr) => (
            <option key={yr} value={String(yr)}>
              {yr}
            </option>
          ))}
        </select>
      </div>

      {/* Degree & Branch */}
      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <label
            htmlFor="filter-degree"
            className="mb-1.5 block text-xs font-medium text-ink"
          >
            Degree
          </label>
          <select
            id="filter-degree"
            value={degree}
            onChange={(e) => updateParam({ degree: e.target.value })}
            className="h-9 w-full rounded-lg border border-border-strong bg-surface px-2.5 text-xs text-ink focus:border-accent"
          >
            <option value="">Any</option>
            {DEGREE_OPTIONS.map((deg) => (
              <option key={deg} value={deg}>
                {deg}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="filter-branch"
            className="mb-1.5 block text-xs font-medium text-ink"
          >
            Branch
          </label>
          <select
            id="filter-branch"
            value={branch}
            onChange={(e) => updateParam({ branch: e.target.value })}
            className="h-9 w-full rounded-lg border border-border-strong bg-surface px-2.5 text-xs text-ink focus:border-accent"
          >
            <option value="">Any</option>
            {BRANCH_OPTIONS.map((br) => (
              <option key={br} value={br}>
                {br}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Location */}
      <Input
        label="Location"
        placeholder="e.g. Bengaluru, Hyderabad"
        value={location}
        onChange={(e) => updateParam({ location: e.target.value })}
      />

      {/* Skills */}
      <TagInput
        label="Required skills"
        placeholder="Add skill (e.g. Python)"
        values={skillsList}
        suggestions={SKILL_SUGGESTIONS.slice(0, 6)}
        maxItems={8}
        onChange={(nextSkills) =>
          updateParam({ skills: nextSkills.join(",") })
        }
      />

      {/* Compensation */}
      <div className="space-y-2.5 border-t border-border pt-4">
        <Input
          label="Min monthly stipend (₹)"
          type="number"
          min="0"
          step="5000"
          placeholder="e.g. 25000"
          value={minStipendInr}
          onChange={(e) => updateParam({ minStipendInr: e.target.value })}
        />

        <label className="flex cursor-pointer items-center gap-2 text-xs text-ink-secondary">
          <input
            type="checkbox"
            checked={hasCompensation}
            onChange={(e) =>
              updateParam({
                hasCompensation: e.target.checked ? "true" : ""
              })
            }
            className="h-3.5 w-3.5 accent-accent"
          />
          <span>Only roles with disclosed stipend/CTC</span>
        </label>
      </div>

      {/* Recently posted */}
      <div>
        <label
          htmlFor="filter-posted-days"
          className="mb-1.5 block text-xs font-medium text-ink"
        >
          Posted within
        </label>
        <select
          id="filter-posted-days"
          value={postedWithinDays}
          onChange={(e) => updateParam({ postedWithinDays: e.target.value })}
          className="h-9 w-full rounded-lg border border-border-strong bg-surface px-3 text-xs text-ink focus:border-accent"
        >
          <option value="">Any time</option>
          <option value="1">Last 24 hours</option>
          <option value="7">Last 7 days</option>
          <option value="14">Last 14 days</option>
          <option value="30">Last 30 days</option>
        </select>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <Navbar />

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <div className="mb-6 flex flex-col justify-between gap-4 border-b border-border pb-6 sm:flex-row sm:items-end">
          <div>
            <Badge variant="accent" className="mb-2">
              India Early-Career Feed
            </Badge>
            <h1 className="font-display text-2xl font-bold text-ink sm:text-3xl">
              Discover Internships & Fresher Jobs
            </h1>
            <p className="mt-1 text-sm text-ink-secondary">
              Filter by academic eligibility, skills, location, and stipend.
              Unknown fields are honestly marked as &ldquo;Not specified&rdquo;.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isAuthenticated ? (
              <>
                <Button
                  variant={savedOnly ? "primary" : "outline"}
                  size="sm"
                  onClick={() =>
                    updateParam({ savedOnly: savedOnly ? "" : "true" })
                  }
                  leftIcon={
                    <Bookmark
                      className={cn("h-3.5 w-3.5", savedOnly && "fill-current")}
                    />
                  }
                >
                  Saved only
                </Button>
                <Button
                  variant={saveSearchOpen ? "primary" : "outline"}
                  size="sm"
                  onClick={() => setSaveSearchOpen((prev) => !prev)}
                  leftIcon={<BellPlus className="h-3.5 w-3.5" />}
                >
                  Save search alert
                </Button>
              </>
            ) : null}

            <Button
              variant="outline"
              size="sm"
              className="lg:hidden"
              onClick={() => setMobileFiltersOpen(true)}
              leftIcon={<SlidersHorizontal className="h-3.5 w-3.5" />}
            >
              Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
            </Button>
          </div>
        </div>

        {isAuthenticated && saveSearchOpen ? (
          <div className="mb-6 flex flex-wrap items-end gap-3 rounded-xl border border-accent-border bg-accent-soft/40 p-4">
            <div className="min-w-[220px] flex-1">
              <Input
                label="Saved search name"
                placeholder="e.g. 2027 Backend Internships"
                value={savedSearchName}
                onChange={(e) => setSavedSearchName(e.target.value)}
              />
            </div>
            <Button
              type="button"
              variant="primary"
              size="md"
              isLoading={saveSearchMutation.isPending}
              disabled={!savedSearchName.trim()}
              onClick={() =>
                saveSearchMutation.mutate({
                  name: savedSearchName.trim(),
                  queryFilters: {
                    search: queryPayload.search,
                    opportunityType: queryPayload.opportunityType,
                    workMode: queryPayload.workMode,
                    gradYear: queryPayload.gradYear,
                    degree: queryPayload.degree,
                    branch: queryPayload.branch,
                    location: queryPayload.location,
                    skills: queryPayload.skills,
                    minStipendInr: queryPayload.minStipendInr,
                    hasCompensation: queryPayload.hasCompensation
                  },
                  gradYears: queryPayload.gradYear ? [queryPayload.gradYear] : [],
                  alertsEnabled: true
                })
              }
            >
              Enable Alert for Current Filters
            </Button>
          </div>
        ) : null}

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Desktop Sidebar Filters */}
          <aside className="hidden lg:col-span-3 lg:block">
            <div className="sticky top-20 rounded-xl border border-border bg-surface p-5">
              {filterFormContent}
            </div>
          </aside>

          {/* Main Search + Sort + Grid */}
          <div className="space-y-5 lg:col-span-9">
            <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex-1">
                <Input
                  placeholder="Search by company, role, or keyword..."
                  value={search}
                  onChange={(e) => updateParam({ search: e.target.value })}
                  leftIcon={<Search className="h-4 w-4" />}
                  aria-label="Search jobs by company, role, and keyword"
                />
              </div>

              <div className="flex items-center justify-between gap-3 sm:justify-end">
                <span className="font-mono text-xs text-ink-muted">
                  {meta.total} {meta.total === 1 ? "role" : "roles"}
                </span>

                <div className="inline-flex rounded-lg border border-border bg-canvas p-0.5">
                  <button
                    type="button"
                    onClick={() => updateParam({ sort: "recent" })}
                    className={cn(
                      "rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                      sort === "recent"
                        ? "bg-surface text-ink shadow-xs"
                        : "text-ink-secondary hover:text-ink"
                    )}
                  >
                    Recent
                  </button>
                  <button
                    type="button"
                    onClick={() => updateParam({ sort: "relevance" })}
                    className={cn(
                      "rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                      sort === "relevance"
                        ? "bg-surface text-ink shadow-xs"
                        : "text-ink-secondary hover:text-ink"
                    )}
                  >
                    Relevance
                  </button>
                </div>
              </div>
            </div>

            {jobsQuery.isLoading ? (
              <div className="grid gap-4 md:grid-cols-2">
                <JobCardSkeleton />
                <JobCardSkeleton />
                <JobCardSkeleton />
                <JobCardSkeleton />
              </div>
            ) : jobsQuery.isError ? (
              <EmptyState
                title="Unable to load opportunities"
                description="Ensure the Express API and PostgreSQL database are running, then try again."
                action={
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => jobsQuery.refetch()}
                  >
                    Retry
                  </Button>
                }
              />
            ) : jobs.length === 0 ? (
              <EmptyState
                title="No opportunities match your filters"
                description="Try removing one or more filters or broadening your search terms."
                action={
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={resetAllFilters}
                  >
                    Clear all filters
                  </Button>
                }
              />
            ) : (
              <>
                <div className="grid gap-4 md:grid-cols-2">
                  {jobs.map((job) => (
                    <OpportunityCard
                      key={job.id}
                      job={job}
                      onInspect={setInspectedJob}
                      onToggleSave={handleToggleSave}
                      isSaving={saveMutation.isPending}
                    />
                  ))}
                </div>

                {/* Pagination */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3">
                  <span className="text-xs text-ink-secondary">
                    Page <strong className="font-mono text-ink">{meta.page}</strong>{" "}
                    of <strong className="font-mono text-ink">{meta.totalPages}</strong>{" "}
                    · <span className="font-mono">{meta.total}</span> total
                  </span>

                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={meta.page <= 1}
                      onClick={() =>
                        updateParam({ page: String(meta.page - 1) }, false)
                      }
                      leftIcon={<ChevronLeft className="h-3.5 w-3.5" />}
                    >
                      Previous
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={meta.page >= meta.totalPages}
                      onClick={() =>
                        updateParam({ page: String(meta.page + 1) }, false)
                      }
                      rightIcon={<ChevronRight className="h-3.5 w-3.5" />}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </main>

      {/* Mobile Filters Drawer */}
      {mobileFiltersOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-ink/35"
            onClick={() => setMobileFiltersOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full w-80 max-w-[90vw] overflow-y-auto border-r border-border bg-surface p-5 shadow-xl">
            <div className="mb-4 flex items-center justify-between border-b border-border pb-3">
              <span className="font-display text-sm font-semibold text-ink">
                Filter opportunities
              </span>
              <button
                type="button"
                onClick={() => setMobileFiltersOpen(false)}
                aria-label="Close filters"
                className="rounded-lg p-1 text-ink-muted hover:bg-surface-muted cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {filterFormContent}
          </div>
        </div>
      ) : null}

      <OpportunityDetailModal
        job={inspectedJob}
        onClose={() => setInspectedJob(null)}
      />
    </div>
  );
}

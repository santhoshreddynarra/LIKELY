import { useMemo, useState } from "react";
import type { JobSummary, OpportunityType, WorkMode } from "@likely/shared";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  BellRing,
  CheckCircle2,
  Compass,
  FileSearch,
  Filter,
  GraduationCap,
  Layers,
  Lock,
  Search,
  ShieldCheck,
  UserCheck
} from "lucide-react";
import { Link } from "react-router-dom";
import { LikelyWordmark } from "@/components/brand/LikelyWordmark";
import { Navbar } from "@/components/layout/Navbar";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { JobCardSkeleton } from "@/components/ui/LoadingState";
import { useOptionalAuth } from "@/features/auth/AuthContext";
import { OpportunityCard } from "@/features/opportunities/OpportunityCard";
import { OpportunityDetailModal } from "@/features/opportunities/OpportunityDetailModal";
import { fetchJobs } from "@/lib/api";

const howItWorksSteps = [
  {
    step: "01",
    title: "Capture your academic & skill context",
    description:
      "Add your college, degree, branch, graduation year, CGPA, backlog status, and resume once — structured for Indian campus and off-campus criteria."
  },
  {
    step: "02",
    title: "Verify eligibility before investing time",
    description:
      "See branch, batch, CGPA, and location requirements upfront instead of discovering disqualifiers at the final step of an external form."
  },
  {
    step: "03",
    title: "Compare skills & receive timely alerts",
    description:
      "Understand which skills align with a role and get notified when relevant internships or fresher openings publish or approach deadlines."
  },
  {
    step: "04",
    title: "Review and submit applications yourself",
    description:
      "Likely uses an assisted application model: we organize checklists and direct links, while you review every detail and submit personally."
  }
];

const coreFeatures = [
  {
    icon: <Filter className="h-4 w-4 text-accent" />,
    title: "Eligibility-first discovery",
    description:
      "Filter internships and fresher roles by graduation year, branch, degree, CGPA threshold, active backlogs, and work mode."
  },
  {
    icon: <FileSearch className="h-4 w-4 text-accent" />,
    title: "Resume-to-role clarity",
    description:
      "Highlight overlapping and missing technical skills so you can tailor your resume intentionally before applying."
  },
  {
    icon: <UserCheck className="h-4 w-4 text-accent" />,
    title: "Assisted applications, zero spam",
    description:
      "No automated one-click blasting. Students review eligibility, prepare materials, and submit directly on official portals."
  },
  {
    icon: <BellRing className="h-4 w-4 text-accent" />,
    title: "Focused deadline & match alerts",
    description:
      "Track saved roles and receive real-time or scheduled notifications for roles matching your preferences."
  },
  {
    icon: <Layers className="h-4 w-4 text-accent" />,
    title: "Structured, deduplicated feed",
    description:
      "Normalize stipends in INR, CTC in LPA, and closing dates into one calm workspace instead of scattered links and spreadsheets."
  },
  {
    icon: <GraduationCap className="h-4 w-4 text-accent" />,
    title: "Built for all colleges & branches",
    description:
      "Designed for students across tiers, branches, and graduation batches navigating internships and entry-level hiring across India."
  }
];

export function LandingPage() {
  const auth = useOptionalAuth();
  const isAuthenticated = Boolean(auth?.isAuthenticated);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedType, setSelectedType] = useState<"ALL" | OpportunityType>("ALL");
  const [selectedWorkMode, setSelectedWorkMode] = useState<"ALL" | WorkMode>("ALL");
  const [inspectedJob, setInspectedJob] = useState<JobSummary | null>(null);

  const jobsQuery = useQuery({
    queryKey: ["preview-jobs"],
    queryFn: () => fetchJobs({ limit: 8 }),
    enabled: isAuthenticated,
    staleTime: 30_000
  });

  const isLiveFromApi = Boolean(
    isAuthenticated && jobsQuery.data && jobsQuery.data.data.length > 0
  );

  const sourceJobs = useMemo(() => {
    if (!isAuthenticated) return [];
    return jobsQuery.data?.data ?? [];
  }, [isAuthenticated, jobsQuery.data]);

  const filteredJobs = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    return sourceJobs.filter((job) => {
      if (selectedType !== "ALL" && job.opportunityType !== selectedType) {
        return false;
      }
      if (selectedWorkMode !== "ALL" && job.workMode !== selectedWorkMode) {
        return false;
      }
      if (!query) return true;
      return (
        job.title.toLowerCase().includes(query) ||
        job.company.name.toLowerCase().includes(query) ||
        job.location.toLowerCase().includes(query) ||
        job.skills.some((s) => s.name.toLowerCase().includes(query))
      );
    });
  }, [searchTerm, selectedType, selectedWorkMode, sourceJobs]);

  const resetFilters = () => {
    setSearchTerm("");
    setSelectedType("ALL");
    setSelectedWorkMode("ALL");
  };

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <Navbar />

      <main>
        {/* Hero Section */}
        <section className="border-b border-border bg-canvas">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:items-center lg:py-20">
            <div className="lg:col-span-7">
              <Badge variant="accent" className="mb-5">
                Built for Indian students & recent graduates
              </Badge>

              <h1 className="font-display text-4xl font-extrabold tracking-[-0.03em] text-ink sm:text-5xl lg:text-[3.35rem] lg:leading-[1.08]">
                Your next opportunity, found.
              </h1>

              <p className="mt-5 max-w-2xl text-base leading-relaxed text-ink-secondary sm:text-lg">
                Likely helps Indian college students and freshers across all
                colleges, branches, and graduation years discover relevant
                internships and entry-level roles, check eligibility upfront,
                align their resumes, and submit assisted applications with full
                control.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link to="/register">
                  <Button
                    size="lg"
                    variant="primary"
                    rightIcon={<ArrowRight className="h-4 w-4" />}
                  >
                    Create Student Account
                  </Button>
                </Link>
                <Link to="/jobs">
                  <Button size="lg" variant="outline">
                    Browse Jobs
                  </Button>
                </Link>
              </div>

              <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-border pt-6 text-xs font-medium text-ink-secondary">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-accent" />
                  Transparent CGPA, batch & branch checks
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-accent" />
                  Resume-to-role skill alignment
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-accent" />
                  Assisted self-submission
                </span>
              </div>
            </div>

            {/* Structured Hero Product Preview */}
            <div className="lg:col-span-5">
              <div className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
                <div className="flex items-center justify-between border-b border-border pb-3.5">
                  <div>
                    <p className="text-xs font-medium text-ink-muted">
                      Illustrative Eligibility Card
                    </p>
                    <p className="mt-0.5 font-display text-sm font-semibold text-ink">
                      Software Engineering Intern · Bengaluru
                    </p>
                  </div>
                  <Badge variant="accent">Internship</Badge>
                </div>

                <div className="mt-4 space-y-3">
                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <div className="rounded-lg border border-border bg-canvas p-3">
                      <span className="text-ink-muted">Monthly Stipend</span>
                      <p className="mt-1 font-mono text-sm font-semibold text-ink">
                        ₹40,000–₹55,000
                      </p>
                    </div>
                    <div className="rounded-lg border border-border bg-canvas p-3">
                      <span className="text-ink-muted">Graduation Batch</span>
                      <p className="mt-1 font-mono text-sm font-semibold text-ink">
                        2026, 2027
                      </p>
                    </div>
                  </div>

                  <div className="rounded-xl border border-border bg-canvas p-3.5">
                    <div className="flex items-center justify-between text-xs font-semibold text-ink">
                      <span className="inline-flex items-center gap-1.5">
                        <ShieldCheck className="h-4 w-4 text-accent" />
                        Eligibility Summary
                      </span>
                      <span className="text-ink-muted">Verified Criteria</span>
                    </div>
                    <ul className="mt-2.5 space-y-1.5 text-xs text-ink-secondary">
                      <li className="flex items-center justify-between">
                        <span>Minimum CGPA</span>
                        <span className="font-mono font-medium text-ink">≥ 7.0 / 10</span>
                      </li>
                      <li className="flex items-center justify-between">
                        <span>Active Backlogs</span>
                        <span className="font-mono font-medium text-ink">0 allowed</span>
                      </li>
                      <li className="flex items-center justify-between">
                        <span>Eligible Branches</span>
                        <span className="font-medium text-ink">CSE, IT, ECE, EEE</span>
                      </li>
                    </ul>
                  </div>

                  <div className="flex items-center justify-between rounded-xl border border-accent-border bg-accent-soft/60 px-3.5 py-2.5 text-xs">
                    <span className="font-medium text-ink">
                      Application model: Student reviews & submits
                    </span>
                    <Compass className="h-4 w-4 text-accent shrink-0" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Clear Explanation Section */}
        <section className="border-b border-border bg-surface">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-16">
            <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
              <div className="lg:col-span-5">
                <p className="text-xs font-semibold uppercase tracking-wider text-accent">
                  What Likely Solves
                </p>
                <h2 className="mt-2 font-display text-2xl font-bold text-ink sm:text-3xl">
                  Built for clarity in a fragmented off-campus search.
                </h2>
              </div>

              <div className="grid gap-6 sm:grid-cols-2 lg:col-span-7">
                <div className="rounded-xl border border-border bg-canvas p-5">
                  <h3 className="font-display text-sm font-semibold text-ink">
                    No more hunting across messy links
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
                    Students often rely on forwarded messages, spreadsheets, and
                    disjointed portals. Likely brings structured internship and
                    fresher listings into one clean interface.
                  </p>
                </div>

                <div className="rounded-xl border border-border bg-canvas p-5">
                  <h3 className="font-display text-sm font-semibold text-ink">
                    Intentional applications over blind volume
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
                    Instead of opaque auto-apply bots, Likely surfaces clear
                    eligibility constraints and skill alignment first—helping
                    you apply thoughtfully to roles that truly fit.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section id="how-it-works" className="border-b border-border bg-canvas">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-16">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-wider text-accent">
                How It Works
              </p>
              <h2 className="mt-2 font-display text-2xl font-bold text-ink sm:text-3xl">
                Four calm steps from discovery to self-submission.
              </h2>
            </div>

            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {howItWorksSteps.map((item) => (
                <div
                  key={item.step}
                  className="rounded-xl border border-border bg-surface p-5"
                >
                  <span className="font-mono text-xs font-semibold text-accent">
                    {item.step}
                  </span>
                  <h3 className="mt-3 font-display text-base font-semibold text-ink">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
                    {item.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Core Features */}
        <section id="features" className="border-b border-border bg-surface">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-16">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-wider text-accent">
                Core Capabilities
              </p>
              <h2 className="mt-2 font-display text-2xl font-bold text-ink sm:text-3xl">
                Designed around what Indian students actually need to decide.
              </h2>
            </div>

            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {coreFeatures.map((feature) => (
                <Card key={feature.title}>
                  <CardHeader>
                    <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-lg border border-accent-border bg-accent-soft">
                      {feature.icon}
                    </div>
                    <CardTitle>{feature.title}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-sm leading-relaxed text-ink-secondary">
                      {feature.description}
                    </p>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </section>

        {/* Opportunity Discovery Preview */}
        <section id="preview" className="border-b border-border bg-canvas">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-16">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <div className="flex items-center gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-accent">
                    Opportunity Discovery
                  </p>
                  <Badge variant={isLiveFromApi ? "success" : "neutral"}>
                    {isAuthenticated ? "Verified Feed" : "Members Only"}
                  </Badge>
                </div>
                <h2 className="mt-2 font-display text-2xl font-bold text-ink sm:text-3xl">
                  See how roles, eligibility, and checklists appear.
                </h2>
              </div>

              {isAuthenticated ? (
                <Link to="/jobs">
                  <Button
                    variant="outline"
                    size="sm"
                    rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
                  >
                    Open job discovery
                  </Button>
                </Link>
              ) : (
                <Link to="/login">
                  <Button
                    variant="outline"
                    size="sm"
                    rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
                  >
                    Sign in to browse jobs
                  </Button>
                </Link>
              )}
            </div>

            {!isAuthenticated ? (
              <div className="mt-7 rounded-2xl border border-border bg-surface p-8 text-center">
                <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-accent-soft text-accent">
                  <Lock className="h-5 w-5" />
                </div>
                <h3 className="mt-4 font-display text-lg font-semibold text-ink">
                  Sign in to access verified internships and fresher roles
                </h3>
                <p className="mx-auto mt-2 max-w-lg text-sm text-ink-secondary">
                  Job listings, eligibility filters, search results, and
                  application links are available exclusively to authenticated
                  Likely students.
                </p>
                <div className="mt-6 flex flex-wrap justify-center gap-3">
                  <Link to="/register">
                    <Button variant="primary" size="md">
                      Create your Likely account
                    </Button>
                  </Link>
                  <Link to="/login">
                    <Button variant="outline" size="md">
                      Sign in
                    </Button>
                  </Link>
                </div>
              </div>
            ) : (
              <>
                {/* Interactive Filters */}
                <div className="mt-7 flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 lg:flex-row lg:items-center lg:justify-between">
                  <div className="w-full lg:max-w-sm">
                    <Input
                      placeholder="Search role, skill, company, or city..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      leftIcon={<Search className="h-4 w-4" />}
                      aria-label="Filter preview opportunities"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {(
                      [
                        { label: "All roles", value: "ALL" },
                        { label: "Internships", value: "INTERNSHIP" },
                        { label: "Fresher jobs", value: "FRESHER_JOB" }
                      ] as const
                    ).map((option) => (
                      <Button
                        key={option.value}
                        size="sm"
                        variant={selectedType === option.value ? "primary" : "secondary"}
                        onClick={() => setSelectedType(option.value)}
                      >
                        {option.label}
                      </Button>
                    ))}

                    <span className="mx-1 hidden h-5 w-px bg-border sm:inline-block" />

                    {(
                      [
                        { label: "Any mode", value: "ALL" },
                        { label: "Remote", value: "REMOTE" },
                        { label: "Hybrid", value: "HYBRID" },
                        { label: "On-site", value: "ONSITE" }
                      ] as const
                    ).map((mode) => (
                      <Button
                        key={mode.value}
                        size="sm"
                        variant={selectedWorkMode === mode.value ? "outline" : "ghost"}
                        onClick={() => setSelectedWorkMode(mode.value)}
                      >
                        {mode.label}
                      </Button>
                    ))}
                  </div>
                </div>

                {/* Preview Cards */}
                <div className="mt-6">
                  {jobsQuery.isLoading ? (
                    <div className="grid gap-4 md:grid-cols-2">
                      <JobCardSkeleton />
                      <JobCardSkeleton />
                    </div>
                  ) : filteredJobs.length === 0 ? (
                    <EmptyState
                      title="No preview roles match those filters"
                      description="Try clearing your search or switching role type and work mode filters."
                      action={
                        <Button variant="outline" size="sm" onClick={resetFilters}>
                          Reset filters
                        </Button>
                      }
                    />
                  ) : (
                    <div className="grid gap-4 md:grid-cols-2">
                      {filteredJobs.slice(0, 4).map((job) => (
                        <OpportunityCard
                          key={job.id}
                          job={job}
                          onInspect={setInspectedJob}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </section>

        {/* Call to Action */}
        <section className="bg-surface">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-16">
            <div className="flex flex-col items-start justify-between gap-6 rounded-2xl border border-border bg-canvas p-7 sm:p-10 lg:flex-row lg:items-center">
              <div className="max-w-xl">
                <h2 className="font-display text-2xl font-bold text-ink sm:text-3xl">
                  Ready to explore the Likely workspace foundation?
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-ink-secondary sm:text-base">
                  Inspect live PostgreSQL opportunity queries, test assisted
                  application checklists, and check platform health directly in
                  the workspace preview.
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                <Link to="/workspace">
                  <Button
                    size="lg"
                    variant="primary"
                    rightIcon={<ArrowRight className="h-4 w-4" />}
                  >
                    Launch Workspace Preview
                  </Button>
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-border bg-canvas">
        <div className="mx-auto flex max-w-6xl flex-col justify-between gap-6 px-4 py-10 sm:flex-row sm:items-center sm:px-6">
          <LikelyWordmark size="sm" showTagline />

          <div className="flex flex-wrap items-center gap-6 text-xs text-ink-secondary">
            <a href="/#how-it-works" className="hover:text-ink">
              How it works
            </a>
            <a href="/#features" className="hover:text-ink">
              Features
            </a>
            <a href="/#preview" className="hover:text-ink">
              Preview
            </a>
            <Link to="/workspace" className="hover:text-ink">
              Workspace
            </Link>
            <span className="text-ink-muted">
              © {new Date().getFullYear()} Likely · Phase 1 Foundation
            </span>
          </div>
        </div>
      </footer>

      <OpportunityDetailModal
        job={inspectedJob}
        onClose={() => setInspectedJob(null)}
      />
    </div>
  );
}

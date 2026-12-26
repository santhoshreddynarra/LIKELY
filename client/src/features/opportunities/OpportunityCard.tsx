import type { JobSummary } from "@likely/shared";
import { resolveJobExternalApplicationUrl } from "@/lib/externalUrl";
import {
  ArrowUpRight,
  Bookmark,
  Building2,
  CalendarClock,
  GraduationCap,
  MapPin,
  Sparkles
} from "lucide-react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/Card";
import { EligibilityBadge } from "@/features/matching/EligibilityBadge";
import { cn } from "@/lib/cn";
import {
  formatCompensation,
  formatGradYears,
  formatPostedDate
} from "@/lib/format";

interface OpportunityCardProps {
  job: JobSummary;
  onInspect?: (job: JobSummary) => void;
  onToggleSave?: (job: JobSummary) => void;
  isSaving?: boolean;
  detailHref?: string;
}

const workModeLabels = {
  ONSITE: "On-site",
  HYBRID: "Hybrid",
  REMOTE: "Remote"
};

export function OpportunityCard({
  job,
  onInspect,
  onToggleSave,
  isSaving = false,
  detailHref
}: OpportunityCardProps) {
  const isInternship = job.opportunityType === "INTERNSHIP";
  const resolvedDetailHref = detailHref ?? `/jobs/${job.slug}`;
  const match = job.match ?? null;

  return (
    <Card interactive className="flex flex-col justify-between">
      <div>
        <CardHeader className="pb-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs font-medium text-ink-secondary">
                <Building2 className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
                <span className="truncate">{job.company.name}</span>
                {job.company.isVerified ? (
                  <span
                    title="Verified company profile"
                    className="inline-block h-1.5 w-1.5 rounded-full bg-accent"
                  />
                ) : null}
              </div>
              <Link
                to={resolvedDetailHref}
                className="mt-1.5 block font-display text-base font-semibold leading-snug text-ink hover:text-accent transition-colors"
              >
                {job.title}
              </Link>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <Badge variant={isInternship ? "accent" : "neutral"}>
                {isInternship ? "Internship" : "Full-time / Fresher"}
              </Badge>
              {job.verificationStatus === "LIVE_VERIFIED" ? (
                <Badge variant="success">Verified</Badge>
              ) : job.verificationStatus === "INDEXED" ? (
                <Badge variant="neutral">Not recently verified</Badge>
              ) : null}

              {onToggleSave ? (
                <button
                  type="button"
                  onClick={() => onToggleSave(job)}
                  disabled={isSaving}
                  aria-label={
                    job.isSaved ? `Unsave ${job.title}` : `Save ${job.title}`
                  }
                  aria-pressed={Boolean(job.isSaved)}
                  className={cn(
                    "inline-flex h-7 w-7 items-center justify-center rounded-lg border transition-colors cursor-pointer disabled:opacity-50",
                    job.isSaved
                      ? "border-accent-border bg-accent-soft text-accent"
                      : "border-border bg-surface text-ink-muted hover:border-border-strong hover:text-ink"
                  )}
                >
                  <Bookmark
                    className={cn("h-3.5 w-3.5", job.isSaved && "fill-current")}
                  />
                </button>
              ) : null}
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-3.5 pb-4">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-ink-secondary">
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 text-ink-muted" />
              {job.location} · {workModeLabels[job.workMode]}
            </span>

            <span className="text-ink-secondary">
              Stipend / CTC:{" "}
              <span className="font-mono font-medium text-ink">
                {formatCompensation(job)}
              </span>
            </span>
          </div>

          <div className="rounded-lg border border-border bg-canvas px-3 py-2 text-xs text-ink-secondary">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 font-medium text-ink">
                <GraduationCap className="h-3.5 w-3.5 text-accent" />
                Grad batch:{" "}
                <span className="font-mono">
                  {formatGradYears(job.eligibleGradYears)}
                </span>
              </span>

              {match ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <EligibilityBadge status={match.eligibilityStatus} />
                  <span className="inline-flex items-center gap-1 rounded-md border border-accent-border bg-accent-soft px-2 py-0.5 font-mono text-[11px] font-semibold text-accent">
                    <Sparkles className="h-3 w-3" />
                    {match.overallScore}% match
                  </span>
                </div>
              ) : (
                <span className="inline-flex items-center gap-1 text-[11px] text-ink-muted">
                  <Sparkles className="h-3 w-3 text-accent" />
                  Sign in for personalized match
                </span>
              )}
            </div>

            {match ? (
              <p className="mt-1.5 text-[11px] text-ink-secondary">
                {match.eligibilityStatus === "INELIGIBLE" &&
                match.explanation.gaps[0]
                  ? match.explanation.gaps[0]
                  : match.missingRequiredSkills.length > 0
                    ? `Matched ${match.matchedSkills.length} · Missing required: ${match.missingRequiredSkills.slice(0, 3).join(", ")}`
                    : match.matchedSkills.length > 0
                      ? `Matched skills: ${match.matchedSkills.slice(0, 3).join(", ")}`
                      : match.explanation.eligibilitySummary}
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {job.skills.length > 0 ? (
              <>
                {job.skills.slice(0, 4).map((skill) => (
                  <Badge key={skill.id} variant="neutral">
                    {skill.name}
                  </Badge>
                ))}
                {job.skills.length > 4 ? (
                  <Badge variant="neutral">+{job.skills.length - 4}</Badge>
                ) : null}
              </>
            ) : (
              <span className="text-xs text-ink-muted">
                Skills: Not specified
              </span>
            )}
          </div>
        </CardContent>
      </div>

      <CardFooter className="bg-canvas/60">
        <span className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
          <CalendarClock className="h-3.5 w-3.5" />
          {formatPostedDate(job.postedAt)}
        </span>

        <div className="flex items-center gap-2">
          <Link to={resolvedDetailHref}>
            <Button size="sm" variant="outline">
              Details
            </Button>
          </Link>
          {onInspect ? (
            <Button
              size="sm"
              variant="primary"
              onClick={() => onInspect(job)}
              rightIcon={<ArrowUpRight className="h-3.5 w-3.5" />}
            >
              Review & Apply
            </Button>
          ) : (() => {
            const externalLink = resolveJobExternalApplicationUrl(job);
            if (!externalLink.url) {
              return (
                <Button
                  size="sm"
                  variant="outline"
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
                  size="sm"
                  variant="primary"
                  rightIcon={<ArrowUpRight className="h-3.5 w-3.5" />}
                >
                  {externalLink.kind === "source"
                    ? "View Listing"
                    : "Official Apply"}
                </Button>
              </a>
            );
          })()}
        </div>
      </CardFooter>
    </Card>
  );
}

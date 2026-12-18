import type { JobSummary } from "@likely/shared";
import {
  ArrowUpRight,
  Building2,
  CalendarClock,
  GraduationCap,
  MapPin
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/Card";
import { formatCompensation, formatDeadline } from "@/lib/format";

interface OpportunityCardProps {
  job: JobSummary;
  onInspect: (job: JobSummary) => void;
}

const workModeLabels = {
  ONSITE: "On-site",
  HYBRID: "Hybrid",
  REMOTE: "Remote"
};

export function OpportunityCard({ job, onInspect }: OpportunityCardProps) {
  const isInternship = job.opportunityType === "INTERNSHIP";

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
              <h3 className="mt-1.5 font-display text-base font-semibold leading-snug text-ink">
                {job.title}
              </h3>
            </div>

            <Badge variant={isInternship ? "accent" : "neutral"} className="shrink-0">
              {isInternship ? "Internship" : "Fresher Job"}
            </Badge>
          </div>
        </CardHeader>

        <CardContent className="space-y-3.5 pb-4">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-ink-secondary">
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 text-ink-muted" />
              {job.location} · {workModeLabels[job.workMode]}
            </span>

            <span className="font-mono text-xs font-medium text-ink">
              {formatCompensation(job)}
            </span>

            {job.durationMonths ? (
              <span className="text-ink-muted">{job.durationMonths} mos</span>
            ) : null}
          </div>

          <div className="rounded-lg border border-border bg-canvas px-3 py-2 text-xs text-ink-secondary">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="inline-flex items-center gap-1 font-medium text-ink">
                <GraduationCap className="h-3.5 w-3.5 text-accent" />
                Batch:{" "}
                <span className="font-mono">
                  {job.eligibleGradYears.length > 0
                    ? job.eligibleGradYears.join(", ")
                    : "All"}
                </span>
              </span>
              <span>
                CGPA:{" "}
                <span className="font-mono font-medium text-ink">
                  {job.minCgpa !== null ? `≥ ${job.minCgpa}` : "No cutoff"}
                </span>
              </span>
              <span>
                Backlogs:{" "}
                <span className="font-mono font-medium text-ink">
                  {job.maxActiveBacklogs !== null ? `≤ ${job.maxActiveBacklogs}` : "Flexible"}
                </span>
              </span>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {job.skills.slice(0, 4).map((skill) => (
              <Badge key={skill.id} variant="neutral">
                {skill.name}
              </Badge>
            ))}
          </div>
        </CardContent>
      </div>

      <CardFooter className="bg-canvas/60">
        <span className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
          <CalendarClock className="h-3.5 w-3.5" />
          {formatDeadline(job.deadlineAt)}
        </span>

        <Button
          size="sm"
          variant="outline"
          onClick={() => onInspect(job)}
          rightIcon={<ArrowUpRight className="h-3.5 w-3.5" />}
        >
          Review & Apply
        </Button>
      </CardFooter>
    </Card>
  );
}

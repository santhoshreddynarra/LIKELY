import type { HardCheckStatus, JobMatchSummary } from "@likely/shared";
import {
  CheckCircle2,
  HelpCircle,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  XCircle
} from "lucide-react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "@/components/ui/Card";
import { EligibilityBadge } from "@/features/matching/EligibilityBadge";
import { cn } from "@/lib/cn";

interface MatchBreakdownPanelProps {
  match: JobMatchSummary;
  onRecalculate?: () => void;
  isRecalculating?: boolean;
}

function CheckStatusBadge({ status }: { status: HardCheckStatus }) {
  if (status === "MET") {
    return (
      <Badge variant="success">
        <CheckCircle2 className="h-3 w-3" />
        Met
      </Badge>
    );
  }
  if (status === "FAILED") {
    return (
      <Badge variant="danger">
        <XCircle className="h-3 w-3" />
        Failed
      </Badge>
    );
  }
  return (
    <Badge variant="neutral">
      <HelpCircle className="h-3 w-3" />
      Unknown
    </Badge>
  );
}

export function MatchBreakdownPanel({
  match,
  onRecalculate,
  isRecalculating = false
}: MatchBreakdownPanelProps) {
  const { explanation } = match;
  const preferredSet = new Set(explanation.matchedPreferredSkills);

  return (
    <Card className="border-accent-border bg-surface">
      <CardHeader className="border-b border-border pb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles className="h-4 w-4 text-accent" />
              <CardTitle>Eligibility &amp; Match Breakdown</CardTitle>
              <EligibilityBadge status={match.eligibilityStatus} />
            </div>
            <CardDescription className="mt-1">
              {explanation.eligibilitySummary}
            </CardDescription>
          </div>

          <div className="flex items-center gap-3">
            <div className="rounded-xl border border-accent-border bg-accent-soft px-3.5 py-2 text-right">
              <p className="text-[11px] font-medium text-accent">Match Score</p>
              <p className="font-mono text-xl font-bold text-ink">
                {match.overallScore}
                <span className="text-xs font-normal text-ink-muted">/100</span>
              </p>
            </div>

            {onRecalculate ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                isLoading={isRecalculating}
                onClick={onRecalculate}
                leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              >
                Recalculate
              </Button>
            ) : null}
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-3 text-[11px] text-ink-muted">
          <span>
            Resume source:{" "}
            <strong className="font-medium text-ink">
              {explanation.studentSourcesUsed.primaryResumeTitle ??
                "Profile fields only"}
            </strong>
          </span>
          <span>·</span>
          <span>
            Semantic alignment:{" "}
            <strong className="font-mono text-ink">
              {Math.round(explanation.semanticSimilarity * 100)}%
            </strong>
          </span>
          <span>·</span>
          <span>
            {match.isCached ? "Served from cache" : "Calculated freshly"}
          </span>
          {!explanation.studentSourcesUsed.primaryResumeId ? (
            <Link to="/resumes" className="text-accent hover:underline">
              Upload resume for deeper matching
            </Link>
          ) : null}
        </div>
      </CardHeader>

      <CardContent className="space-y-6 pt-5">
        {/* A. Hard Eligibility Checks */}
        <div>
          <div className="mb-3 flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-accent" />
            <h3 className="font-display text-sm font-semibold text-ink">
              A. Hard Eligibility Evaluation
            </h3>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            {explanation.hardChecks.map((check) => (
              <div
                key={check.criterion}
                className={cn(
                  "rounded-xl border p-3 text-xs",
                  check.status === "FAILED"
                    ? "border-red-200 bg-danger-soft/50"
                    : check.status === "MET"
                      ? "border-emerald-200 bg-success-soft/40"
                      : "border-border bg-canvas"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-ink">{check.label}</span>
                  <CheckStatusBadge status={check.status} />
                </div>
                <div className="mt-1.5 grid grid-cols-2 gap-2 text-[11px]">
                  <div>
                    <span className="text-ink-muted">Required: </span>
                    <span className="font-medium text-ink">
                      {check.requiredValue}
                    </span>
                  </div>
                  <div>
                    <span className="text-ink-muted">Yours: </span>
                    <span className="font-medium text-ink">
                      {check.studentValue}
                    </span>
                  </div>
                </div>
                <p className="mt-1.5 text-[11px] text-ink-secondary">
                  {check.detail}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* B. Weighted Relevance Breakdown (40 / 30 / 20 / 10) */}
        <div className="border-t border-border pt-5">
          <h3 className="mb-3 font-display text-sm font-semibold text-ink">
            B. Transparent Relevance Breakdown (40 / 30 / 20 / 10)
          </h3>

          <div className="space-y-3">
            {explanation.components.map((component) => (
              <div
                key={component.key}
                className="rounded-xl border border-border bg-canvas p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-ink">
                    {component.label}{" "}
                    <span className="font-normal text-ink-muted">
                      ({component.weightPercent}% weight)
                    </span>
                  </span>
                  <span className="font-mono font-semibold text-ink">
                    {component.weightedScore} / {component.weightPercent}
                  </span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
                  <div
                    className="h-full rounded-full bg-accent transition-all"
                    style={{ width: `${component.rawScorePercent}%` }}
                  />
                </div>
                <p className="mt-1.5 text-[11px] text-ink-secondary">
                  {component.summary}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* C. Skills Gap Breakdown */}
        <div className="grid gap-4 border-t border-border pt-5 sm:grid-cols-3">
          <div>
            <p className="mb-2 text-xs font-semibold text-ink">
              Matched skills ({match.matchedSkills.length})
            </p>
            {match.matchedSkills.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {match.matchedSkills.map((skill) => (
                  <Badge key={skill} variant="success">
                    {skill}
                  </Badge>
                ))}
              </div>
            ) : (
              <p className="text-xs text-ink-muted">None matched yet</p>
            )}
          </div>

          <div>
            <p className="mb-2 text-xs font-semibold text-ink">
              Missing required ({match.missingRequiredSkills.length})
            </p>
            {match.missingRequiredSkills.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {match.missingRequiredSkills.map((skill) => (
                  <Badge key={skill} variant="danger">
                    {skill}
                  </Badge>
                ))}
              </div>
            ) : (
              <p className="text-xs text-ink-muted">
                No missing required skills
              </p>
            )}
            {explanation.relatedSkills.length > 0 ? (
              <ul className="mt-2 space-y-1 text-[11px] text-ink-secondary">
                {explanation.relatedSkills.map((rel) => (
                  <li key={rel.requiredSkill}>
                    {rel.requiredSkill} (related: {rel.matchedVia})
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          <div>
            <p className="mb-2 text-xs font-semibold text-ink">
              Preferred skills ({match.preferredSkills.length})
            </p>
            {match.preferredSkills.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {match.preferredSkills.map((skill) => (
                  <Badge
                    key={skill}
                    variant={preferredSet.has(skill) ? "accent" : "neutral"}
                  >
                    {skill}
                    {preferredSet.has(skill) ? " ✓" : ""}
                  </Badge>
                ))}
              </div>
            ) : (
              <p className="text-xs text-ink-muted">Not specified</p>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

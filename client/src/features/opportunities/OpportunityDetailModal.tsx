import { useState } from "react";
import type { JobSummary } from "@likely/shared";
import { CheckCircle2, ExternalLink, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import {
  formatCompensation,
  formatDeadline,
  formatGradYears,
  formatStringList
} from "@/lib/format";

interface OpportunityDetailModalProps {
  job: JobSummary | null;
  onClose: () => void;
}

export function OpportunityDetailModal({
  job,
  onClose
}: OpportunityDetailModalProps) {
  const { notify } = useToast();
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({
    eligibility: true,
    resume: false,
    details: false
  });

  if (!job) return null;

  const allChecked =
    checkedItems.eligibility && checkedItems.resume && checkedItems.details;

  const toggleItem = (key: string) => {
    setCheckedItems((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handlePrepareApplication = () => {
    notify({
      title: "Assisted application review ready",
      description: `Review and submit ${job.title} directly on ${job.company.name}'s official portal.`,
      variant: "success"
    });
    if (typeof window !== "undefined" && typeof window.open === "function") {
      try {
        window.open(job.applyUrl, "_blank", "noopener,noreferrer");
      } catch {
        // Ignore non-browser test environments
      }
    }
    onClose();
  };

  return (
    <Modal
      isOpen={Boolean(job)}
      onClose={onClose}
      title={job.title}
      description={`${job.company.name} · ${job.location}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
          <Button
            variant="primary"
            disabled={!allChecked}
            onClick={handlePrepareApplication}
            rightIcon={<ExternalLink className="h-3.5 w-3.5" />}
          >
            Open Official Application
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={job.opportunityType === "INTERNSHIP" ? "accent" : "neutral"}>
            {job.opportunityType === "INTERNSHIP"
              ? "Internship"
              : "Full-time / Fresher"}
          </Badge>
          <Badge variant="neutral">{formatCompensation(job)}</Badge>
          <Badge variant="neutral">
            Deadline: {formatDeadline(job.deadlineAt)}
          </Badge>
        </div>

        <div>
          <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
            Role overview
          </h4>
          <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">
            {job.description}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-canvas p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-ink">
            <ShieldCheck className="h-4 w-4 text-accent" />
            <span>Eligibility breakdown</span>
          </div>

          <dl className="mt-3 grid grid-cols-2 gap-3 text-xs">
            <div>
              <dt className="text-ink-muted">Graduation years</dt>
              <dd className="mt-0.5 font-mono font-medium text-ink">
                {formatGradYears(job.eligibleGradYears)}
              </dd>
            </div>
            <div>
              <dt className="text-ink-muted">Minimum CGPA</dt>
              <dd className="mt-0.5 font-mono font-medium text-ink">
                {job.minCgpa !== null ? `${job.minCgpa} / 10` : "Not specified"}
              </dd>
            </div>
            <div>
              <dt className="text-ink-muted">Eligible branches</dt>
              <dd className="mt-0.5 font-medium text-ink">
                {formatStringList(job.eligibleBranches)}
              </dd>
            </div>
            <div>
              <dt className="text-ink-muted">Eligible degrees</dt>
              <dd className="mt-0.5 font-medium text-ink">
                {formatStringList(job.eligibleDegrees)}
              </dd>
            </div>
          </dl>

          {job.eligibilityNotes ? (
            <p className="mt-3 border-t border-border pt-2.5 text-xs text-ink-secondary">
              {job.eligibilityNotes}
            </p>
          ) : null}
        </div>

        <div className="rounded-xl border border-accent-border bg-accent-soft/50 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-ink">
            <CheckCircle2 className="h-4 w-4 text-accent" />
            <span>Assisted application checklist</span>
          </div>
          <p className="mt-1 text-xs text-ink-secondary">
            Likely never auto-submits on your behalf. Confirm each step before
            opening the official application form.
          </p>

          <div className="mt-3 space-y-2">
            {[
              {
                key: "eligibility",
                label: "I reviewed the graduation year, branch, and CGPA criteria"
              },
              {
                key: "resume",
                label: "My resume reflects the relevant skills for this role"
              },
              {
                key: "details",
                label: "I am ready to review and submit the official application myself"
              }
            ].map((item) => (
              <label
                key={item.key}
                className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border bg-surface px-3 py-2 text-xs text-ink"
              >
                <input
                  type="checkbox"
                  checked={Boolean(checkedItems[item.key])}
                  onChange={() => toggleItem(item.key)}
                  className="mt-0.5 h-3.5 w-3.5 accent-accent"
                />
                <span>{item.label}</span>
              </label>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
}

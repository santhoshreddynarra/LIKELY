import type { JobSummary } from "@likely/shared";

export function formatInrAmount(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 0
  }).format(amount);
}

export function formatCompensation(job: Pick<
  JobSummary,
  "opportunityType" | "stipendMin" | "stipendMax" | "ctcMinLpa" | "ctcMaxLpa"
>): string {
  if (job.opportunityType === "INTERNSHIP") {
    if (job.stipendMin && job.stipendMax && job.stipendMin !== job.stipendMax) {
      return `₹${formatInrAmount(job.stipendMin)}–₹${formatInrAmount(job.stipendMax)} / mo`;
    }
    if (job.stipendMin) {
      return `₹${formatInrAmount(job.stipendMin)} / mo`;
    }
    return "Stipend disclosed on application";
  }

  if (job.ctcMinLpa && job.ctcMaxLpa && job.ctcMinLpa !== job.ctcMaxLpa) {
    return `${job.ctcMinLpa}–${job.ctcMaxLpa} LPA`;
  }
  if (job.ctcMinLpa) {
    return `${job.ctcMinLpa} LPA`;
  }
  return "CTC disclosed on application";
}

export function formatDeadline(deadlineIso: string | null): string {
  if (!deadlineIso) return "Rolling review";
  const deadline = new Date(deadlineIso);
  if (Number.isNaN(deadline.getTime())) return "Rolling review";

  const diffDays = Math.ceil(
    (deadline.getTime() - Date.now()) / (1000 * 60 * 60 * 24)
  );

  if (diffDays < 0) return "Closed";
  if (diffDays === 0) return "Closes today";
  if (diffDays === 1) return "Closes tomorrow";
  if (diffDays <= 14) return `${diffDays} days left`;

  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short"
  }).format(deadline);
}

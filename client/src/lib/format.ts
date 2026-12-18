import type { JobSummary } from "@likely/shared";

export function formatInrAmount(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 0
  }).format(amount);
}

export function formatCompensation(
  job: Pick<
    JobSummary,
    "opportunityType" | "stipendMin" | "stipendMax" | "ctcMinLpa" | "ctcMaxLpa"
  >
): string {
  if (job.opportunityType === "INTERNSHIP") {
    if (job.stipendMin && job.stipendMax && job.stipendMin !== job.stipendMax) {
      return `₹${formatInrAmount(job.stipendMin)}–₹${formatInrAmount(job.stipendMax)} / mo`;
    }
    if (job.stipendMin) {
      return `₹${formatInrAmount(job.stipendMin)} / mo`;
    }
    if (job.stipendMax) {
      return `Up to ₹${formatInrAmount(job.stipendMax)} / mo`;
    }
    return "Not specified";
  }

  if (job.ctcMinLpa && job.ctcMaxLpa && job.ctcMinLpa !== job.ctcMaxLpa) {
    return `${job.ctcMinLpa}–${job.ctcMaxLpa} LPA`;
  }
  if (job.ctcMinLpa) {
    return `${job.ctcMinLpa} LPA`;
  }
  if (job.ctcMaxLpa) {
    return `Up to ${job.ctcMaxLpa} LPA`;
  }
  return "Not specified";
}

export function formatPostedDate(postedIso: string | null): string {
  if (!postedIso) return "Not specified";
  const posted = new Date(postedIso);
  if (Number.isNaN(posted.getTime())) return "Not specified";

  const diffDays = Math.floor(
    (Date.now() - posted.getTime()) / (1000 * 60 * 60 * 24)
  );

  if (diffDays <= 0) return "Posted today";
  if (diffDays === 1) return "Posted 1d ago";
  if (diffDays <= 14) return `Posted ${diffDays}d ago`;

  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric"
  }).format(posted);
}

export function formatDeadline(deadlineIso: string | null): string {
  if (!deadlineIso) return "Not specified";
  const deadline = new Date(deadlineIso);
  if (Number.isNaN(deadline.getTime())) return "Not specified";

  const diffDays = Math.ceil(
    (deadline.getTime() - Date.now()) / (1000 * 60 * 60 * 24)
  );

  if (diffDays < 0) return "Closed";
  if (diffDays === 0) return "Closes today";
  if (diffDays === 1) return "Closes tomorrow";
  if (diffDays <= 14) return `${diffDays} days left`;

  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric"
  }).format(deadline);
}

export function formatGradYears(years: number[]): string {
  return years.length > 0 ? years.join(", ") : "Not specified";
}

export function formatStringList(items: string[]): string {
  return items.length > 0 ? items.join(", ") : "Not specified";
}

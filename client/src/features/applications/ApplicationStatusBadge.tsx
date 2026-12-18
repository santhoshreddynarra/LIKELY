import type { ApplicationStatus } from "@likely/shared";
import { Badge, type BadgeVariant } from "@/components/ui/Badge";

export const APPLICATION_STATUS_OPTIONS: Array<{
  value: ApplicationStatus;
  label: string;
  variant: BadgeVariant;
}> = [
  { value: "INTERESTED", label: "Interested", variant: "neutral" },
  { value: "SAVED", label: "Saved", variant: "neutral" },
  { value: "APPLIED", label: "Applied", variant: "accent" },
  {
    value: "ONLINE_ASSESSMENT",
    label: "Online assessment",
    variant: "warning"
  },
  { value: "INTERVIEW", label: "Interview", variant: "accent" },
  { value: "SELECTED", label: "Selected", variant: "success" },
  { value: "REJECTED", label: "Rejected", variant: "danger" },
  { value: "WITHDRAWN", label: "Withdrawn", variant: "neutral" }
];

const STATUS_MAP = new Map(
  APPLICATION_STATUS_OPTIONS.map((item) => [item.value, item])
);

export function ApplicationStatusBadge({
  status,
  className
}: {
  status: ApplicationStatus;
  className?: string;
}) {
  const meta = STATUS_MAP.get(status) ?? {
    value: status,
    label: status,
    variant: "neutral" as BadgeVariant
  };
  return (
    <Badge variant={meta.variant} className={className}>
      {meta.label}
    </Badge>
  );
}

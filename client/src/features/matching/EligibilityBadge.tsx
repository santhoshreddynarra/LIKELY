import type { EligibilityStatus } from "@likely/shared";
import { AlertCircle, CheckCircle2, HelpCircle, XCircle } from "lucide-react";
import { Badge, type BadgeVariant } from "@/components/ui/Badge";

const ELIGIBILITY_META: Record<
  EligibilityStatus,
  { label: string; variant: BadgeVariant; icon: typeof CheckCircle2 }
> = {
  ELIGIBLE: {
    label: "Eligible",
    variant: "success",
    icon: CheckCircle2
  },
  POSSIBLY_ELIGIBLE: {
    label: "Possibly eligible",
    variant: "warning",
    icon: AlertCircle
  },
  INELIGIBLE: {
    label: "Ineligible",
    variant: "danger",
    icon: XCircle
  },
  UNKNOWN: {
    label: "Unknown",
    variant: "neutral",
    icon: HelpCircle
  }
};

export function EligibilityBadge({
  status,
  className
}: {
  status: EligibilityStatus;
  className?: string;
}) {
  const meta = ELIGIBILITY_META[status];
  const Icon = meta.icon;

  return (
    <Badge variant={meta.variant} className={className}>
      <Icon className="h-3 w-3 shrink-0" />
      {meta.label}
    </Badge>
  );
}

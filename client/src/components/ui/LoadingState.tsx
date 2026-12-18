import { Loader2 } from "lucide-react";
import { cn } from "@/lib/cn";

export function LoadingSpinner({ className }: { className?: string }) {
  return (
    <Loader2
      className={cn("h-5 w-5 animate-spin text-accent", className)}
      aria-hidden="true"
    />
  );
}

export function LoadingState({
  label = "Loading opportunities...",
  className
}: {
  label?: string;
  className?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "flex flex-col items-center justify-center rounded-xl border border-border bg-surface px-6 py-12 text-center",
        className
      )}
    >
      <LoadingSpinner className="h-6 w-6" />
      <p className="mt-3 text-sm font-medium text-ink-secondary">{label}</p>
    </div>
  );
}

export function JobCardSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="rounded-xl border border-border bg-surface p-5 animate-pulse"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-2 flex-1">
          <div className="h-3.5 w-28 rounded bg-surface-subtle" />
          <div className="h-5 w-3/4 rounded bg-surface-subtle" />
        </div>
        <div className="h-6 w-20 rounded-md bg-surface-muted" />
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <div className="h-5 w-24 rounded bg-surface-muted" />
        <div className="h-5 w-24 rounded bg-surface-muted" />
        <div className="h-5 w-20 rounded bg-surface-muted" />
      </div>
      <div className="mt-5 flex items-center justify-between border-t border-border pt-3.5">
        <div className="h-4 w-32 rounded bg-surface-muted" />
        <div className="h-8 w-28 rounded-lg bg-surface-subtle" />
      </div>
    </div>
  );
}

import { cn } from "@/lib/cn";

interface LikelyWordmarkProps {
  className?: string;
  size?: "sm" | "md" | "lg";
  showTagline?: boolean;
}

const iconSizes = {
  sm: "h-6 w-6",
  md: "h-7 w-7",
  lg: "h-8 w-8"
};

const textSizes = {
  sm: "text-lg",
  md: "text-xl",
  lg: "text-2xl"
};

export function LikelyWordmark({
  className,
  size = "md",
  showTagline = false
}: LikelyWordmarkProps) {
  return (
    <div className={cn("inline-flex items-center gap-2.5 select-none", className)}>
      <svg
        viewBox="0 0 32 32"
        aria-hidden="true"
        className={cn(iconSizes[size], "shrink-0")}
      >
        <rect width="32" height="32" rx="8" fill="#1E4FD8" />
        <path
          d="M10 9.5V22h11"
          stroke="#FFFFFF"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
        <path
          d="M15.5 14.5L21 9m0 0h-4m4 0v4"
          stroke="#FFFFFF"
          strokeWidth="2.3"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      </svg>

      <div className="flex flex-col leading-none">
        <span
          className={cn(
            "font-display font-bold tracking-[-0.04em] text-ink",
            textSizes[size]
          )}
        >
          Likely<span className="text-accent">.</span>
        </span>
        {showTagline ? (
          <span className="mt-1 text-[11px] font-medium text-ink-muted tracking-normal">
            Your next opportunity, found.
          </span>
        ) : null}
      </div>
    </div>
  );
}

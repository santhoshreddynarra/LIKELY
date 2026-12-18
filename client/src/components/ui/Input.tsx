import { useId, type InputHTMLAttributes, type ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
  leftIcon?: ReactNode;
  rightElement?: ReactNode;
}

export function Input({
  label,
  hint,
  error,
  leftIcon,
  rightElement,
  id,
  className,
  ...props
}: InputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const messageId = `${inputId}-message`;

  return (
    <div className="w-full">
      {label ? (
        <label
          htmlFor={inputId}
          className="mb-1.5 block text-xs font-medium text-ink"
        >
          {label}
        </label>
      ) : null}

      <div className="relative flex items-center">
        {leftIcon ? (
          <span
            className="pointer-events-none absolute left-3 text-ink-muted"
            aria-hidden="true"
          >
            {leftIcon}
          </span>
        ) : null}

        <input
          id={inputId}
          aria-invalid={Boolean(error)}
          aria-describedby={hint || error ? messageId : undefined}
          className={cn(
            "h-10 w-full rounded-lg border bg-surface text-sm text-ink placeholder:text-ink-muted transition-colors",
            leftIcon ? "pl-9" : "pl-3.5",
            rightElement ? "pr-10" : "pr-3.5",
            error
              ? "border-danger focus:border-danger"
              : "border-border-strong focus:border-accent",
            className
          )}
          {...props}
        />

        {rightElement ? (
          <div className="absolute right-2.5 flex items-center">
            {rightElement}
          </div>
        ) : null}
      </div>

      {error ? (
        <p id={messageId} className="mt-1.5 text-xs text-danger" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p id={messageId} className="mt-1.5 text-xs text-ink-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

import { useId, useState, type KeyboardEvent } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";

interface TagInputProps {
  label: string;
  hint?: string;
  placeholder: string;
  values: string[];
  suggestions?: string[];
  maxItems?: number;
  onChange: (nextValues: string[]) => void;
}

export function TagInput({
  label,
  hint,
  placeholder,
  values,
  suggestions = [],
  maxItems = 15,
  onChange
}: TagInputProps) {
  const inputId = useId();
  const [draft, setDraft] = useState("");

  const addValue = (rawValue: string) => {
    const trimmed = rawValue.trim();
    if (!trimmed) return;
    if (values.length >= maxItems) return;

    const alreadyExists = values.some(
      (item) => item.toLowerCase() === trimmed.toLowerCase()
    );
    if (!alreadyExists) {
      onChange([...values, trimmed]);
    }
    setDraft("");
  };

  const removeValue = (target: string) => {
    onChange(values.filter((item) => item !== target));
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault();
      addValue(draft);
    } else if (
      event.key === "Backspace" &&
      draft.length === 0 &&
      values.length > 0
    ) {
      onChange(values.slice(0, -1));
    }
  };

  return (
    <div className="space-y-2.5">
      <div>
        <label
          htmlFor={inputId}
          className="block text-xs font-medium text-ink"
        >
          {label}
        </label>
        {hint ? (
          <p className="mt-0.5 text-xs text-ink-muted">{hint}</p>
        ) : null}
      </div>

      <div className="flex gap-2">
        <input
          id={inputId}
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className="h-10 flex-1 rounded-lg border border-border-strong bg-surface px-3.5 text-sm text-ink placeholder:text-ink-muted focus:border-accent"
        />
        <Button
          type="button"
          variant="outline"
          size="md"
          onClick={() => addValue(draft)}
          disabled={!draft.trim() || values.length >= maxItems}
          leftIcon={<Plus className="h-3.5 w-3.5" />}
        >
          Add
        </Button>
      </div>

      {values.length > 0 ? (
        <div className="flex flex-wrap gap-1.5" aria-label={`Selected ${label}`}>
          {values.map((item) => (
            <span
              key={item}
              className="inline-flex items-center gap-1 rounded-md border border-accent-border bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent"
            >
              <span>{item}</span>
              <button
                type="button"
                onClick={() => removeValue(item)}
                aria-label={`Remove ${item}`}
                className="rounded p-0.5 hover:bg-accent/10 cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      ) : null}

      {suggestions.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <span className="text-[11px] font-medium text-ink-muted">
            Suggestions:
          </span>
          {suggestions.map((suggestion) => {
            const isSelected = values.some(
              (item) => item.toLowerCase() === suggestion.toLowerCase()
            );
            return (
              <button
                key={suggestion}
                type="button"
                onClick={() =>
                  isSelected ? removeValue(suggestion) : addValue(suggestion)
                }
                className={cn(
                  "rounded-md border px-2 py-0.5 text-xs transition-colors cursor-pointer",
                  isSelected
                    ? "border-accent bg-accent text-white"
                    : "border-border bg-surface text-ink-secondary hover:border-border-strong hover:text-ink"
                )}
              >
                {isSelected ? "✓ " : "+ "}
                {suggestion}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

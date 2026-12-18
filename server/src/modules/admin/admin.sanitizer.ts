const SAFE_OPERATIONAL_KEYS = new Set([
  "board_token",
  "company_name",
  "company_slug",
  "early_career_only",
  "india_only",
  "adapter_type",
  "adaptertype",
  "selectors",
  "rawcount",
  "ratelimitms",
  "respectrobotstxt"
]);

const SENSITIVE_KEY_PATTERN =
  /secret|token|password|passwd|apikey|api_key|authorization|auth|cookie|credential|private_key|signature|webhook|dsn|connectionstring/i;

function maskSensitiveString(raw: string): string {
  return raw
    .replace(/(Bearer\s+)[A-Za-z0-9._\-+/=]+/gi, "$1[REDACTED]")
    .replace(/((?:https?|postgresql|redis):\/\/)[^/@\s]+:[^/@\s]+@/gi, "$1[REDACTED]@");
}

function sanitizeValue(value: unknown, depth = 0): unknown {
  if (depth > 6) {
    return "[TRUNCATED]";
  }

  if (value === null || value === undefined) {
    return value;
  }

  if (typeof value === "string") {
    return maskSensitiveString(value);
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item, depth + 1));
  }

  if (typeof value === "object") {
    const output: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      const normalizedKey = key.toLowerCase();
      if (
        !SAFE_OPERATIONAL_KEYS.has(normalizedKey) &&
        SENSITIVE_KEY_PATTERN.test(key)
      ) {
        output[key] = "[REDACTED]";
      } else {
        output[key] = sanitizeValue(val, depth + 1);
      }
    }
    return output;
  }

  return String(value);
}

export function redactSensitiveJson(
  value: unknown
): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  return sanitizeValue(value) as Record<string, unknown>;
}

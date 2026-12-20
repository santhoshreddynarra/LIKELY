const PLACEHOLDER_HOSTNAMES = new Set([
  "example.invalid",
  "example.com",
  "example.org",
  "example.net",
  "localhost",
  "127.0.0.1",
  "0.0.0.0",
  "::1",
  "[::1]"
]);

function isDisallowedHost(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase();
  if (!lower) return true;
  if (PLACEHOLDER_HOSTNAMES.has(lower)) return true;
  if (lower.endsWith(".invalid") || lower.endsWith(".local")) return true;
  if (
    lower.endsWith(".example.com") ||
    lower.endsWith(".example.org") ||
    lower.endsWith(".example.net")
  ) {
    return true;
  }
  return false;
}

export function isValidExternalJobUrl(
  rawUrl: string | null | undefined
): rawUrl is string {
  if (typeof rawUrl !== "string") return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    return !isDisallowedHost(parsed.hostname);
  } catch {
    return false;
  }
}

export function sanitizeExternalJobUrl(
  rawUrl: string | null | undefined
): string | null {
  if (!isValidExternalJobUrl(rawUrl)) {
    return null;
  }
  return rawUrl.trim();
}

export interface JobExternalUrlCandidate {
  applicationUrl?: string | null;
  applyUrl?: string | null;
  sourceUrl?: string | null;
}

export interface ResolvedExternalJobLink {
  url: string | null;
  kind: "application" | "source" | "none";
}

export function resolveJobExternalApplicationUrl(
  job: JobExternalUrlCandidate | null | undefined
): ResolvedExternalJobLink {
  if (!job) {
    return { url: null, kind: "none" };
  }

  const directUrl =
    sanitizeExternalJobUrl(job.applicationUrl) ??
    sanitizeExternalJobUrl(job.applyUrl);
  if (directUrl) {
    return { url: directUrl, kind: "application" };
  }

  const listingUrl = sanitizeExternalJobUrl(job.sourceUrl);
  if (listingUrl) {
    return { url: listingUrl, kind: "source" };
  }

  return { url: null, kind: "none" };
}

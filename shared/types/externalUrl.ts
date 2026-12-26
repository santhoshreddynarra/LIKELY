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

export const DISALLOWED_JOB_BOARD_HOSTS = [
  "indeed.com",
  "indeed.co.in",
  "wellfound.com",
  "angel.co",
  "internshala.com",
  "naukri.com",
  "glassdoor.com",
  "glassdoor.co.in",
  "cutshort.io",
  "instahyre.com",
  "monster.com",
  "monsterindia.com",
  "foundit.in",
  "foundit.com",
  "shine.com",
  "timesjobs.com",
  "ziprecruiter.com",
  "simplyhired.com",
  "jooble.org",
  "adzuna.in",
  "adzuna.com",
  "talent.com",
  "unstop.com",
  "apna.co",
  "hirist.tech",
  "freshersworld.com",
  "ambitionbox.com",
  "snaphunt.com",
  "hirect.in",
  "google.com",
  "rapidapi.com",
  "bit.ly",
  "tinyurl.com",
  "t.co",
  "goo.gl",
  "ow.ly",
  "is.gd",
  "buff.ly",
  "rb.gy",
  "shorturl.at",
  "cutt.ly"
] as const;

function matchesHostOrSubdomain(hostname: string, domain: string): boolean {
  return hostname === domain || hostname.endsWith(`.${domain}`);
}

export function isDisallowedJobBoardUrl(
  rawUrl: string | null | undefined
): boolean {
  const validUrl = sanitizeExternalJobUrl(rawUrl);
  if (!validUrl) return true;
  try {
    const host = new URL(validUrl).hostname.toLowerCase();
    return DISALLOWED_JOB_BOARD_HOSTS.some((blocked) =>
      matchesHostOrSubdomain(host, blocked)
    );
  } catch {
    return true;
  }
}

export function isPermittedFinalJobUrl(
  rawUrl: string | null | undefined
): boolean {
  const validUrl = sanitizeExternalJobUrl(rawUrl);
  if (!validUrl) return false;
  if (isDisallowedJobBoardUrl(validUrl)) return false;
  try {
    const parsed = new URL(validUrl);
    const host = parsed.hostname.toLowerCase();
    if (matchesHostOrSubdomain(host, "linkedin.com")) {
      return parsed.pathname.toLowerCase().includes("/jobs");
    }
    return true;
  } catch {
    return false;
  }
}

const PROTECTED_ATS_AND_PORTAL_DOMAINS = [
  "greenhouse.io",
  "lever.co",
  "ashbyhq.com",
  "myworkdayjobs.com",
  "linkedin.com"
] as const;

function isPrivateOrLookalikeHost(hostname: string): boolean {
  if (hostname.split(".").some((label) => label.startsWith("xn--"))) {
    return true;
  }
  for (const protectedDomain of PROTECTED_ATS_AND_PORTAL_DOMAINS) {
    if (
      hostname.includes(protectedDomain) &&
      !matchesHostOrSubdomain(hostname, protectedDomain)
    ) {
      return true;
    }
  }
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)) {
    const parts = hostname.split(".").map(Number);
    const [a = 0, b = 0] = parts;
    if (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return true;
    }
  }
  if (hostname.startsWith("[") || hostname.includes(":")) {
    return true;
  }
  return false;
}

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
  return isPrivateOrLookalikeHost(lower);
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
    if (parsed.username || parsed.password) {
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

export function detectSourcePlatform(
  rawUrl: string | null | undefined,
  explicitPlatform?: string | null,
  adapterType?: string | null
): string | null {
  if (explicitPlatform && explicitPlatform.trim().length > 0) {
    return explicitPlatform.trim();
  }

  const validUrl = sanitizeExternalJobUrl(rawUrl);
  if (validUrl) {
    try {
      const host = new URL(validUrl).hostname.toLowerCase();
      if (host === "linkedin.com" || host.endsWith(".linkedin.com")) {
        return "LinkedIn";
      }
      if (host === "naukri.com" || host.endsWith(".naukri.com")) {
        return "Naukri";
      }
      if (
        host === "boards.greenhouse.io" ||
        host === "job-boards.greenhouse.io" ||
        host.endsWith(".greenhouse.io")
      ) {
        return "Greenhouse";
      }
      if (host.endsWith(".myworkdayjobs.com")) {
        return "Workday";
      }
      if (host === "jobs.lever.co" || host.endsWith(".lever.co")) {
        return "Lever";
      }
      if (host === "jobs.ashbyhq.com" || host.endsWith(".ashbyhq.com")) {
        return "Ashby";
      }
      if (host === "wellfound.com" || host.endsWith(".wellfound.com")) {
        return "Wellfound";
      }
      if (host === "internshala.com" || host.endsWith(".internshala.com")) {
        return "Internshala";
      }
      return "Company Website";
    } catch {
      return null;
    }
  }

  switch ((adapterType ?? "").toLowerCase()) {
    case "greenhouse":
      return "Greenhouse";
    case "workday":
      return "Workday";
    case "linkedin":
      return "LinkedIn";
    case "lever":
      return "Lever";
    case "ashby":
      return "Ashby";
    case "generic_careers":
    case "company_careers":
      return "Company Website";
    default:
      return null;
  }
}

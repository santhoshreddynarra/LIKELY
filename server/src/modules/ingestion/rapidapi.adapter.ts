import {
  detectSourcePlatform,
  isDisallowedJobBoardUrl,
  isPermittedFinalJobUrl,
  sanitizeExternalJobUrl
} from "@likely/shared";
import { getEnv } from "../../config/env";
import { getLogger } from "../../config/logger";
import type { NormalizedJobInput } from "./ingestion.schema";
import { computeJobContentHash } from "./ingestion.service";

export interface RapidApiCareerSiteJob {
  id?: string | number;
  title?: string;
  company?: string | { name?: string; website?: string; url?: string };
  organization?: string;
  applyUrl?: string;
  apply_url?: string;
  url?: string;
  sourceUrl?: string;
  employmentType?: string;
  ai_employment_type?: string;
  workMode?: string;
  category?: string;
  subcategory?: string;
  experienceLevel?: string;
  minimumYears?: number | null;
  description?: string;
  country?: string;
  state?: string;
  city?: string;
  locations_normalized?: string[];
  postedDate?: string;
  lastSeenLive?: string;
  salary?: string;
  deadline?: string;
}

export interface RapidApiSearchResponse {
  jobs?: RapidApiCareerSiteJob[];
  data?: RapidApiCareerSiteJob[];
  results?: RapidApiCareerSiteJob[];
  nextCursor?: string | null;
  next_cursor?: string | null;
}

export interface RapidApiQuerySpec {
  label: string;
  q: string;
  employmentType?: string;
  experienceLevel?: string;
}

export const INDIA_EARLY_CAREER_QUERIES: readonly RapidApiQuerySpec[] = [
  {
    label: "India Software & Tech Internships",
    q: '"Software Engineer Intern" OR "SDE Intern" OR "Backend Developer Intern" OR "Frontend Developer Intern" OR "Full Stack Developer Intern" OR "AI/ML Intern" OR "Machine Learning Intern" OR "Data Science Intern"',
    employmentType: "internship"
  },
  {
    label: "India Fresher & Graduate Software Roles",
    q: '"Software Engineer Fresher" OR "Graduate Software Engineer" OR "Associate Software Engineer" OR "Junior Backend Developer" OR "Junior Full Stack Developer" OR "Entry-Level Software Engineer"',
    employmentType: "full-time"
  }
] as const;

const INDIA_LOCATION_TOKENS = [
  "india",
  "hyderabad",
  "bengaluru",
  "bangalore",
  "chennai",
  "pune",
  "mumbai",
  "delhi",
  "new delhi",
  "delhi ncr",
  "ncr",
  "gurugram",
  "gurgaon",
  "noida",
  "kolkata",
  "ahmedabad",
  "jaipur",
  "kochi",
  "coimbatore",
  "indore",
  "chandigarh",
  "bhubaneswar",
  "thiruvananthapuram"
];

const SENIOR_TITLE_RE =
  /\b(?:senior|sr\.?|staff|principal|lead|architect|manager|director|vp|vice\s+president|head\s+of|chief|iii|iv)\b/i;
const INTERN_RE = /\b(?:intern|internship|trainee|apprentice|co-?op)\b/i;
const FRESHER_RE =
  /\b(?:fresher|graduate|new\s*grad|entry[\s-]*level|associate|junior|jr\.?|sde[\s-]*1|sde[\s-]*i|0[\s-]*[12]\s*years?)\b/i;
const HIGH_EXP_RE =
  /\b([3-9]|\d{2})\+?\s*(?:to\s*\d+\s*)?years?\s+(?:of\s+)?(?:relevant\s+|professional\s+)?experience\b/i;

const CLOSED_VACANCY_RE =
  /\b(?:this\s+job\s+is\s+no\s+longer\s+available|position\s+has\s+been\s+filled|no\s+longer\s+accepting\s+applications|job\s+expired|vacancy\s+closed)\b/i;

const CURATED_SKILLS: Array<[RegExp, string]> = [
  [/\bpython\b/i, "Python"],
  [/\btypescript\b/i, "TypeScript"],
  [/\bjavascript\b/i, "JavaScript"],
  [/\bnode\.?js\b/i, "Node.js"],
  [/\breact(?:\.?js)?\b/i, "React"],
  [/\bnext\.?js\b/i, "Next.js"],
  [/\bjava\b/i, "Java"],
  [/\bgo(?:lang)?\b/i, "Go"],
  [/\bpostgresql|postgres\b/i, "PostgreSQL"],
  [/\bmongodb\b/i, "MongoDB"],
  [/\bredis\b/i, "Redis"],
  [/\bdocker\b/i, "Docker"],
  [/\bkubernetes\b/i, "Kubernetes"],
  [/\baws\b/i, "AWS"],
  [/\bpytorch\b/i, "PyTorch"],
  [/\btensorflow\b/i, "TensorFlow"],
  [/\bsql\b/i, "SQL"],
  [/\bgit\b/i, "Git"],
  [/\bplaywright\b/i, "Playwright"],
  [/\bterraform\b/i, "Terraform"]
];

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 120);
}

export function isIndiaJobLocation(
  locationText: string,
  country?: string | null
): boolean {
  const combined = `${country ?? ""} ${locationText}`.toLowerCase();
  return INDIA_LOCATION_TOKENS.some((token) => combined.includes(token));
}

export function classifyRapidApiOpportunity(
  title: string,
  employmentType: string,
  experienceLevel: string,
  minimumYears: number | null | undefined,
  description: string
): "INTERNSHIP" | "FRESHER_JOB" | null {
  if (SENIOR_TITLE_RE.test(title)) return null;
  if (typeof minimumYears === "number" && minimumYears > 2) return null;
  if (HIGH_EXP_RE.test(description)) return null;

  const expLower = experienceLevel.toLowerCase();
  if (
    expLower.includes("senior") ||
    expLower.includes("staff") ||
    expLower.includes("lead") ||
    expLower.includes("mid-level")
  ) {
    return null;
  }

  if (
    INTERN_RE.test(title) ||
    employmentType.toLowerCase().includes("intern")
  ) {
    return "INTERNSHIP";
  }

  if (
    FRESHER_RE.test(title) ||
    expLower.includes("fresher") ||
    expLower.includes("entry") ||
    expLower.includes("junior") ||
    expLower.includes("graduate") ||
    FRESHER_RE.test(description)
  ) {
    return "FRESHER_JOB";
  }

  // Default full-time entry-level roles without high experience requirements
  if (
    employmentType.toLowerCase().includes("full") &&
    !HIGH_EXP_RE.test(description)
  ) {
    return "FRESHER_JOB";
  }

  return null;
}

export async function resolveAndVerifyJobUrl(
  rawUrl: string,
  fetchFn: typeof fetch = fetch,
  enableLiveCheck = true
): Promise<{
  finalUrl: string | null;
  verificationStatus: "LIVE_VERIFIED" | "INDEXED" | "CLOSED";
  lastVerifiedAt: string | null;
}> {
  const sanitized = sanitizeExternalJobUrl(rawUrl);
  if (!sanitized || isDisallowedJobBoardUrl(sanitized)) {
    return { finalUrl: null, verificationStatus: "CLOSED", lastVerifiedAt: null };
  }

  if (!enableLiveCheck) {
    return isPermittedFinalJobUrl(sanitized)
      ? { finalUrl: sanitized, verificationStatus: "INDEXED", lastVerifiedAt: null }
      : { finalUrl: null, verificationStatus: "CLOSED", lastVerifiedAt: null };
  }

  let currentUrl = sanitized;
  try {
    for (let hop = 0; hop < 3; hop += 1) {
      const resp = await fetchFn(currentUrl, {
        method: "HEAD",
        redirect: "manual",
        signal: AbortSignal.timeout(5000)
      });

      if (resp.status >= 300 && resp.status < 400) {
        const location = resp.headers.get("location");
        if (!location) break;
        const resolved = new URL(location, currentUrl).toString();
        if (!isPermittedFinalJobUrl(resolved)) {
          return {
            finalUrl: null,
            verificationStatus: "CLOSED",
            lastVerifiedAt: null
          };
        }
        currentUrl = resolved;
        continue;
      }

      if (resp.status === 404 || resp.status === 410) {
        return {
          finalUrl: null,
          verificationStatus: "CLOSED",
          lastVerifiedAt: null
        };
      }

      if (resp.status >= 200 && resp.status < 300) {
        return isPermittedFinalJobUrl(currentUrl)
          ? {
              finalUrl: currentUrl,
              verificationStatus: "LIVE_VERIFIED",
              lastVerifiedAt: new Date().toISOString()
            }
          : { finalUrl: null, verificationStatus: "CLOSED", lastVerifiedAt: null };
      }

      if (resp.status === 405) {
        const getResp = await fetchFn(currentUrl, {
          method: "GET",
          redirect: "manual",
          signal: AbortSignal.timeout(5000)
        });
        if (getResp.status === 404 || getResp.status === 410) {
          return {
            finalUrl: null,
            verificationStatus: "CLOSED",
            lastVerifiedAt: null
          };
        }
        if (getResp.status >= 200 && getResp.status < 300) {
          const text = await getResp.text();
          if (CLOSED_VACANCY_RE.test(text.slice(0, 8000))) {
            return {
              finalUrl: null,
              verificationStatus: "CLOSED",
              lastVerifiedAt: null
            };
          }
          return isPermittedFinalJobUrl(currentUrl)
            ? {
                finalUrl: currentUrl,
                verificationStatus: "LIVE_VERIFIED",
                lastVerifiedAt: new Date().toISOString()
              }
            : { finalUrl: null, verificationStatus: "CLOSED", lastVerifiedAt: null };
        }
      }

      // 403/429 anti-bot shield: do not bypass, mark as INDEXED rather than LIVE_VERIFIED
      break;
    }
  } catch {
    // Network timeout/error during live check -> treat as INDEXED if URL itself is permitted
  }

  return isPermittedFinalJobUrl(currentUrl)
    ? { finalUrl: currentUrl, verificationStatus: "INDEXED", lastVerifiedAt: null }
    : { finalUrl: null, verificationStatus: "CLOSED", lastVerifiedAt: null };
}

export interface RapidApiAdapterOptions {
  apiKey?: string;
  apiHost?: string;
  fetchFn?: typeof fetch;
  enableLiveUrlVerification?: boolean;
  maxPagesPerQuery?: number;
  pageDelayMs?: number;
  requestTimeoutMs?: number;
  maxRetries?: number;
  retryBaseDelayMs?: number;
}

export interface RapidApiDiscoveryResult {
  items: Array<
    NormalizedJobInput & {
      verificationStatus: "LIVE_VERIFIED" | "INDEXED";
      lastVerifiedAt: string | null;
    }
  >;
  discoveredCount: number;
  acceptedCount: number;
  rejectedCount: number;
  failedRequests: number;
  errors: string[];
}

function sleep(ms: number): Promise<void> {
  return ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
}

export class RapidApiCareerSiteAdapter {
  private readonly apiKey: string;
  private readonly apiHost: string;
  private readonly apiEndpoint: string;
  private readonly fetchFn: typeof fetch;
  private readonly enableLiveUrlVerification: boolean;
  private readonly maxPagesPerQuery: number;
  private readonly pageDelayMs: number;
  private readonly requestTimeoutMs: number;
  private readonly maxRetries: number;
  private readonly retryBaseDelayMs: number;

  constructor(options: RapidApiAdapterOptions = {}) {
    const env = getEnv();
    this.apiKey = (options.apiKey ?? env.RAPIDAPI_KEY ?? "").trim();
    this.apiHost = (options.apiHost ?? env.RAPIDAPI_HOST).trim();
    this.apiEndpoint = env.RAPIDAPI_ENDPOINT;
    this.fetchFn = options.fetchFn ?? fetch;
    this.enableLiveUrlVerification = options.enableLiveUrlVerification ?? true;
    this.maxPagesPerQuery = options.maxPagesPerQuery ?? 10;
    this.pageDelayMs = options.pageDelayMs ?? 400;
    this.requestTimeoutMs = options.requestTimeoutMs ?? 15000;
    this.maxRetries = options.maxRetries ?? 3;
    this.retryBaseDelayMs = options.retryBaseDelayMs ?? 750;
  }

  private async fetchPageWithRetry(
    url: string
  ): Promise<RapidApiSearchResponse> {
    let lastErr: Error | null = null;

    for (let attempt = 1; attempt <= this.maxRetries; attempt += 1) {
      try {
        const response = await this.fetchFn(url, {
          method: "GET",
          headers: {
            "X-RapidAPI-Key": this.apiKey,
            "X-RapidAPI-Host": this.apiHost,
            Accept: "application/json"
          },
          signal: AbortSignal.timeout(this.requestTimeoutMs)
        });

        if (response.status === 401 || response.status === 403) {
          throw new Error(
            `RapidAPI authentication/subscription rejected (${response.status})`
          );
        }

        if (response.status === 429 || response.status >= 500) {
          const retryAfter = Number(response.headers.get("retry-after") ?? "0");
          const delayMs =
            retryAfter > 0
              ? retryAfter * 1000
              : this.retryBaseDelayMs * 2 ** (attempt - 1);
          lastErr = new Error(`RapidAPI HTTP ${response.status}`);
          if (attempt < this.maxRetries) {
            await sleep(delayMs);
            continue;
          }
          throw lastErr;
        }

        if (!response.ok) {
          throw new Error(`RapidAPI unexpected HTTP ${response.status}`);
        }

        const parsed = (await response.json()) as unknown;
        if (!parsed || typeof parsed !== "object") {
          throw new Error("RapidAPI returned invalid JSON payload");
        }
        if (Array.isArray(parsed)) {
          return { jobs: parsed as RapidApiCareerSiteJob[] };
        }
        return parsed as RapidApiSearchResponse;
      } catch (err) {
        lastErr = err instanceof Error ? err : new Error(String(err));
        const isAuthFailure = lastErr.message.includes("authentication/subscription");
        if (isAuthFailure || attempt >= this.maxRetries) {
          throw lastErr;
        }
        await sleep(this.retryBaseDelayMs * 2 ** (attempt - 1));
      }
    }

    throw lastErr ?? new Error("RapidAPI request failed");
  }

  async discoverIndiaEarlyCareerJobs(
    queries: readonly RapidApiQuerySpec[] = INDIA_EARLY_CAREER_QUERIES
  ): Promise<RapidApiDiscoveryResult> {
    if (!this.apiKey) {
      throw new Error("RAPIDAPI_KEY is not configured");
    }

    const logger = getLogger();
    const seenExternalOrUrl = new Set<string>();
    const accepted: RapidApiDiscoveryResult["items"] = [];
    const errors: string[] = [];
    let discoveredCount = 0;
    let rejectedCount = 0;
    let failedRequests = 0;

    for (const spec of queries) {
      let cursor: string | null = null;
      let page = 0;

      while (page < this.maxPagesPerQuery) {
        page += 1;
        const params = new URLSearchParams({
          countries: "India",
          q: spec.q,
          includeDescription: "true"
        });
        if (spec.employmentType) params.set("employmentType", spec.employmentType);
        if (spec.experienceLevel) params.set("experienceLevel", spec.experienceLevel);
        if (cursor) params.set("cursor", cursor);

        const endpointUrl = `https://${this.apiHost}${this.apiEndpoint}?${params.toString()}`;

        let payload: RapidApiSearchResponse;
        try {
          payload = await this.fetchPageWithRetry(endpointUrl);
        } catch (err) {
          failedRequests += 1;
          const msg = err instanceof Error ? err.message : String(err);
          errors.push(`${spec.label} (page ${page}): ${msg}`);
          logger.warn({ query: spec.label, page, err: msg }, "RapidAPI query failed");
          break;
        }

        const rawJobs = payload.jobs ?? payload.data ?? payload.results ?? [];
        if (!Array.isArray(rawJobs) || rawJobs.length === 0) {
          break;
        }

        for (const raw of rawJobs) {
          discoveredCount += 1;

          const title = String(raw.title ?? "").trim();
          const companyObj =
            typeof raw.company === "object" && raw.company !== null
              ? raw.company
              : null;
          const companyName = String(
            companyObj?.name ?? raw.company ?? raw.organization ?? ""
          ).trim();
          const companyWebsite =
            sanitizeExternalJobUrl(companyObj?.website ?? companyObj?.url) ??
            null;
          const rawApplyUrl = String(
            raw.applyUrl ?? raw.apply_url ?? raw.url ?? ""
          ).trim();
          const rawSourceUrl = String(
            raw.sourceUrl ?? raw.url ?? rawApplyUrl
          ).trim();

          if (!title || !companyName || !rawApplyUrl) {
            rejectedCount += 1;
            continue;
          }

          const locationParts = [
            raw.city,
            raw.state,
            raw.country,
            ...(raw.locations_normalized ?? [])
          ]
            .filter(Boolean)
            .join(", ");
          const locationText = locationParts || "India";

          if (!isIndiaJobLocation(locationText, raw.country)) {
            rejectedCount += 1;
            continue;
          }

          const description = String(raw.description ?? "").trim() || `${title} at ${companyName} (${locationText}).`;
          const opportunityType = classifyRapidApiOpportunity(
            title,
            String(raw.employmentType ?? raw.ai_employment_type ?? ""),
            String(raw.experienceLevel ?? ""),
            raw.minimumYears,
            description
          );
          if (!opportunityType) {
            rejectedCount += 1;
            continue;
          }

          if (raw.deadline) {
            const deadlineMs = Date.parse(raw.deadline);
            if (!Number.isNaN(deadlineMs) && deadlineMs <= Date.now()) {
              rejectedCount += 1;
              continue;
            }
          }

          const verification = await resolveAndVerifyJobUrl(
            rawApplyUrl,
            this.fetchFn,
            this.enableLiveUrlVerification
          );
          if (!verification.finalUrl || verification.verificationStatus === "CLOSED") {
            rejectedCount += 1;
            continue;
          }

          const validSourceUrl =
            sanitizeExternalJobUrl(rawSourceUrl) &&
            isPermittedFinalJobUrl(rawSourceUrl)
              ? rawSourceUrl.trim()
              : verification.finalUrl;

          const externalId = String(
            raw.id ?? slugify(`${companyName}-${title}-${verification.finalUrl}`)
          ).slice(0, 150);

          const dedupeKey = `${externalId}::${verification.finalUrl}`;
          if (seenExternalOrUrl.has(dedupeKey)) {
            continue;
          }
          seenExternalOrUrl.add(dedupeKey);

          const workModeRaw = String(raw.workMode ?? "").toLowerCase();
          const combinedText = `${locationText} ${description}`.toLowerCase();
          const workMode = workModeRaw.includes("remote") || combinedText.includes("remote")
            ? "REMOTE"
            : workModeRaw.includes("hybrid") || combinedText.includes("hybrid")
              ? "HYBRID"
              : "ONSITE";

          const skills: string[] = [];
          for (const [re, label] of CURATED_SKILLS) {
            if (re.test(`${title} ${description}`) && !skills.includes(label)) {
              skills.push(label);
            }
          }

          const platform =
            detectSourcePlatform(verification.finalUrl) ?? "Company Website";
          const companySlug = slugify(companyName) || "company";
          const slug = slugify(`${title}-${companyName}-${externalId.slice(0, 24)}`);

          const itemBase: NormalizedJobInput = {
            externalId,
            externalJobId: externalId,
            slug,
            title,
            companyName,
            companySlug,
            companyWebsiteUrl: companyWebsite,
            canonicalUrl: validSourceUrl,
            applyUrl: verification.finalUrl,
            applicationUrl: verification.finalUrl,
            originalApplicationUrl: verification.finalUrl,
            sourceUrl: validSourceUrl,
            sourcePlatform: platform,
            sourceType: platform === "LinkedIn" ? "JOB_BOARD" : "COMPANY_CAREERS",
            sourceName: platform,
            opportunityType,
            workMode,
            location: locationText,
            isIndiaRemote: workMode === "REMOTE",
            eligibleBranches: [],
            eligibleDegrees: [],
            eligibleGradYears: [],
            skills,
            description,
            eligibilityNotes: raw.experienceLevel
              ? `Experience level: ${raw.experienceLevel}`
              : null,
            postedAt:
              raw.postedDate && !Number.isNaN(Date.parse(raw.postedDate))
                ? new Date(raw.postedDate).toISOString()
                : null,
            deadlineAt:
              raw.deadline && !Number.isNaN(Date.parse(raw.deadline))
                ? new Date(raw.deadline).toISOString()
                : null
          };

          itemBase.contentHash = computeJobContentHash(itemBase);
          accepted.push({
            ...itemBase,
            verificationStatus: verification.verificationStatus,
            lastVerifiedAt: verification.lastVerifiedAt
          });
        }

        const nextCursor = payload.nextCursor ?? payload.next_cursor ?? null;
        if (!nextCursor || nextCursor === cursor) {
          break;
        }
        cursor = nextCursor;
        await sleep(this.pageDelayMs);
      }
    }

    return {
      items: accepted,
      discoveredCount,
      acceptedCount: accepted.length,
      rejectedCount,
      failedRequests,
      errors
    };
  }
}

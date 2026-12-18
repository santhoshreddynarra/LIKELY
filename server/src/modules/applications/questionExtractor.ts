import type {
  ApplicationQuestionSource,
  ApplicationQuestionType,
  PortalSupportLevel
} from "@likely/shared";

export interface ExtractedPortalQuestion {
  id: string;
  prompt: string;
  fieldName: string;
  type: ApplicationQuestionType;
  required: boolean;
  options: string[];
  source: ApplicationQuestionSource;
}

export interface PortalQuestionExtractionResult {
  portalSupportLevel: PortalSupportLevel;
  portalCompatibilityNote: string;
  captchaOrLoginDetected: boolean;
  questions: ExtractedPortalQuestion[];
}

export type PortalHttpFetcher = (
  url: string,
  init?: RequestInit
) => Promise<Response>;

const ANTI_BOT_OR_LOGIN_MARKERS = [
  "g-recaptcha",
  "recaptcha",
  "hcaptcha",
  "cf-turnstile",
  "verify you are human",
  "checking your browser",
  "type=\"password\"",
  "type='password'",
  "sign in to apply",
  "log in to apply",
  "sign in to your account"
];

function slugField(prefix: string, idx: number, raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
  return `${prefix}_${idx}_${cleaned || "field"}`;
}

export function buildPreparationFallbackQuestions(job: {
  title: string;
  companyName: string;
  location: string;
  workMode: string;
  skills: string[];
  eligibleGradYears: number[];
}): ExtractedPortalQuestion[] {
  const skillsFocus =
    job.skills.length > 0
      ? job.skills.slice(0, 4).join(", ")
      : "relevant software engineering skills";
  const gradNote =
    job.eligibleGradYears.length > 0
      ? ` (target batch: ${job.eligibleGradYears.join(", ")})`
      : "";

  return [
    {
      id: "prep-why-role",
      prompt: `Why are you interested in the ${job.title} role at ${job.companyName}?`,
      fieldName: "prep_why_company_role",
      type: "TEXTAREA",
      required: false,
      options: [],
      source: "PREPARATION"
    },
    {
      id: "prep-project-fit",
      prompt: `Briefly describe a project or experience using ${skillsFocus}.`,
      fieldName: "prep_relevant_project",
      type: "TEXTAREA",
      required: false,
      options: [],
      source: "PREPARATION"
    },
    {
      id: "prep-availability",
      prompt: `Confirm your graduation batch${gradNote} and availability for ${job.location} (${job.workMode}).`,
      fieldName: "prep_availability_eligibility",
      type: "TEXT",
      required: false,
      options: [],
      source: "PREPARATION"
    }
  ];
}

function mapGreenhouseFieldType(ghType: string | undefined): ApplicationQuestionType {
  switch ((ghType || "").toLowerCase()) {
    case "textarea":
    case "long_text":
      return "TEXTAREA";
    case "multi_value_single_select":
      return "SELECT";
    case "yes_no":
      return "BOOLEAN";
    case "input_file":
      return "TEXT";
    default:
      return "TEXT";
  }
}

function decodeBasicHtml(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function hasBotOrAuthProtection(htmlBody: string): boolean {
  const lower = htmlBody.toLowerCase();
  return ANTI_BOT_OR_LOGIN_MARKERS.some((marker) => lower.includes(marker));
}

function extractPublicHtmlFormQuestions(
  htmlBody: string
): ExtractedPortalQuestion[] {
  const formMatch = htmlBody.match(/<form\b[^>]*>([\s\S]*?)<\/form>/i);
  if (!formMatch?.[1]) return [];
  const formHtml = formMatch[1];

  const results: ExtractedPortalQuestion[] = [];
  const labelMap = new Map<string, string>();
  const labelRegex = /<label\b[^>]*for=["']([^"']+)["'][^>]*>([\s\S]*?)<\/label>/gi;
  let lMatch: RegExpExecArray | null;
  while ((lMatch = labelRegex.exec(formHtml)) !== null) {
    if (lMatch[1] && lMatch[2]) {
      const cleaned = decodeBasicHtml(lMatch[2]);
      if (cleaned) labelMap.set(lMatch[1], cleaned);
    }
  }

  const fieldRegex =
    /<(input|textarea|select)\b([^>]*)>([\s\S]*?)(?:<\/\1>)?/gi;
  let fMatch: RegExpExecArray | null;
  let idx = 0;

  while ((fMatch = fieldRegex.exec(formHtml)) !== null && results.length < 15) {
    const tag = (fMatch[1] ?? "").toLowerCase();
    const attrs = fMatch[2] ?? "";
    const inner = fMatch[3] ?? "";

    const typeMatch = attrs.match(/\btype=["']([^"']+)["']/i);
    const inputType = (typeMatch?.[1] ?? "text").toLowerCase();
    if (
      tag === "input" &&
      ["hidden", "submit", "button", "reset", "file", "password"].includes(
        inputType
      )
    ) {
      continue;
    }

    const nameMatch = attrs.match(/\bname=["']([^"']+)["']/i);
    const idMatch = attrs.match(/\bid=["']([^"']+)["']/i);
    const placeholderMatch = attrs.match(/\bplaceholder=["']([^"']+)["']/i);
    const ariaMatch = attrs.match(/\baria-label=["']([^"']+)["']/i);
    const required = /\brequired\b/i.test(attrs);

    const fieldId = idMatch?.[1] ?? "";
    const fieldName = nameMatch?.[1] ?? fieldId;
    const prompt =
      (fieldId ? labelMap.get(fieldId) : undefined) ??
      ariaMatch?.[1]?.trim() ??
      placeholderMatch?.[1]?.trim() ??
      fieldName;

    if (!prompt) continue;

    let qType: ApplicationQuestionType = "TEXT";
    if (tag === "textarea") qType = "TEXTAREA";
    else if (tag === "select") qType = "SELECT";
    else if (inputType === "email") qType = "EMAIL";
    else if (inputType === "url") qType = "URL";
    else if (inputType === "number") qType = "NUMBER";

    const options: string[] = [];
    if (tag === "select") {
      const optRegex = /<option\b[^>]*>([\s\S]*?)<\/option>/gi;
      let oMatch: RegExpExecArray | null;
      while ((oMatch = optRegex.exec(inner)) !== null) {
        const optText = decodeBasicHtml(oMatch[1] ?? "");
        if (optText && !/^select\b/i.test(optText)) {
          options.push(optText);
        }
      }
    }

    results.push({
      id: `html-${idx}`,
      prompt,
      fieldName: fieldName || slugField("html", idx, prompt),
      type: qType,
      required,
      options,
      source: "HTML_FORM"
    });
    idx += 1;
  }

  return results;
}

export async function extractApplicationQuestionsFromPortal(
  job: {
    title: string;
    companyName: string;
    location: string;
    workMode: string;
    applyUrl: string;
    skills: string[];
    eligibleGradYears: number[];
  },
  options?: {
    allowExternalFetch?: boolean;
    fetcher?: PortalHttpFetcher;
  }
): Promise<PortalQuestionExtractionResult> {
  const fetcher: PortalHttpFetcher = options?.fetcher ?? fetch;
  const allowFetch = options?.allowExternalFetch === true;
  const fallbackQuestions = buildPreparationFallbackQuestions(job);

  let parsedUrl: URL | null = null;
  try {
    parsedUrl = new URL(job.applyUrl);
  } catch {
    return {
      portalSupportLevel: "MANUAL_ASSISTED",
      portalCompatibilityNote:
        "Invalid or relative application URL; prepared standard application questions for manual review.",
      captchaOrLoginDetected: false,
      questions: fallbackQuestions
    };
  }

  const host = parsedUrl.hostname.toLowerCase();
  const isLocalOrPlaceholder =
    host === "example.invalid" ||
    host.endsWith(".invalid") ||
    host === "localhost" ||
    host === "127.0.0.1";

  if (!allowFetch || (isLocalOrPlaceholder && !options?.fetcher)) {
    return {
      portalSupportLevel: "MANUAL_ASSISTED",
      portalCompatibilityNote:
        "Portal schema was not auto-fetched. Likely generated concise preparation questions below; you can also paste custom portal prompts manually before submitting on the official site.",
      captchaOrLoginDetected: false,
      questions: fallbackQuestions
    };
  }

  // 1. Greenhouse public Job Board API schema
  const ghMatch = job.applyUrl.match(
    /(?:boards|job-boards)\.greenhouse\.io\/([^/]+)\/jobs\/(\d+)/i
  );
  if (ghMatch?.[1] && ghMatch[2]) {
    const apiUrl = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(ghMatch[1])}/jobs/${encodeURIComponent(ghMatch[2])}?questions=true`;
    try {
      const response = await fetcher(apiUrl, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(6000)
      });

      if (response.status === 401 || response.status === 403 || response.status === 429) {
        return {
          portalSupportLevel: "MANUAL_ASSISTED",
          portalCompatibilityNote:
            "Greenhouse board declined unauthenticated schema access; Likely respects portal access restrictions. Review questions directly on the official portal.",
          captchaOrLoginDetected: true,
          questions: fallbackQuestions
        };
      }

      if (response.ok) {
        const data = (await response.json()) as {
          questions?: Array<{
            label?: string;
            required?: boolean;
            fields?: Array<{
              name?: string;
              type?: string;
              values?: Array<{ label?: string }>;
            }>;
          }>;
        };

        const extracted: ExtractedPortalQuestion[] = [];
        for (const [idx, q] of (data.questions ?? []).entries()) {
          const prompt = (q.label ?? "").trim();
          const primaryField = q.fields?.[0];
          const fieldName = primaryField?.name ?? slugField("gh", idx, prompt);
          if (!prompt) continue;
          if (primaryField?.type === "input_file") continue;

          extracted.push({
            id: `gh-${idx}`,
            prompt,
            fieldName,
            type: mapGreenhouseFieldType(primaryField?.type),
            required: Boolean(q.required),
            options: (primaryField?.values ?? [])
              .map((v) => (v.label ?? "").trim())
              .filter(Boolean),
            source: "GREENHOUSE"
          });
        }

        if (extracted.length > 0) {
          return {
            portalSupportLevel: "GREENHOUSE_API_SCHEMA",
            portalCompatibilityNote:
              "Extracted official application questions from Greenhouse public Job Board API. You must still review, confirm answers, and submit manually.",
            captchaOrLoginDetected: false,
            questions: extracted
          };
        }
      }
    } catch {
      // Safe fallback below
    }
  }

  // 2. Lever public posting schema
  const leverMatch = job.applyUrl.match(
    /jobs\.lever\.co\/([^/]+)\/([a-zA-Z0-9-]+)/i
  );
  if (leverMatch?.[1] && leverMatch[2]) {
    const apiUrl = `https://api.lever.co/v0/postings/${encodeURIComponent(leverMatch[1])}/${encodeURIComponent(leverMatch[2])}`;
    try {
      const response = await fetcher(apiUrl, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(6000)
      });
      if (response.ok) {
        return {
          portalSupportLevel: "LEVER_SCHEMA",
          portalCompatibilityNote:
            "Lever public posting detected. Basic contact/profile links support query prefill; review any custom Lever questions directly on the portal before submitting.",
          captchaOrLoginDetected: false,
          questions: [
            {
              id: "lever-name",
              prompt: "Full Name",
              fieldName: "name",
              type: "TEXT",
              required: true,
              options: [],
              source: "LEVER"
            },
            {
              id: "lever-email",
              prompt: "Email Address",
              fieldName: "email",
              type: "EMAIL",
              required: true,
              options: [],
              source: "LEVER"
            },
            {
              id: "lever-phone",
              prompt: "Phone Number",
              fieldName: "phone",
              type: "TEXT",
              required: false,
              options: [],
              source: "LEVER"
            },
            {
              id: "lever-linkedin",
              prompt: "LinkedIn URL",
              fieldName: "urls[LinkedIn]",
              type: "URL",
              required: false,
              options: [],
              source: "LEVER"
            },
            {
              id: "lever-github",
              prompt: "GitHub URL",
              fieldName: "urls[GitHub]",
              type: "URL",
              required: false,
              options: [],
              source: "LEVER"
            },
            ...fallbackQuestions.slice(0, 2)
          ]
        };
      }
    } catch {
      // Safe fallback below
    }
  }

  // 3. Public unauthenticated HTML career form (aborts immediately on CAPTCHA / login / 401 / 403)
  try {
    const response = await fetcher(job.applyUrl, {
      headers: { Accept: "text/html,application/xhtml+xml" },
      signal: AbortSignal.timeout(6000)
    });

    if (response.status === 401 || response.status === 403 || response.status === 429) {
      return {
        portalSupportLevel: "MANUAL_ASSISTED",
        portalCompatibilityNote: `Portal returned HTTP ${response.status} (authentication or anti-bot restriction). Likely will never bypass protections — open the official URL directly to apply.`,
        captchaOrLoginDetected: true,
        questions: fallbackQuestions
      };
    }

    const contentType = response.headers.get("content-type") ?? "";
    if (response.ok && contentType.includes("text/html")) {
      const html = (await response.text()).slice(0, 200_000);
      if (hasBotOrAuthProtection(html)) {
        return {
          portalSupportLevel: "MANUAL_ASSISTED",
          portalCompatibilityNote:
            "Detected CAPTCHA or login gate on target portal. Likely does not bypass anti-bot or authentication barriers — fill and submit directly in your browser.",
          captchaOrLoginDetected: true,
          questions: fallbackQuestions
        };
      }

      const formQuestions = extractPublicHtmlFormQuestions(html);
      if (formQuestions.length > 0) {
        return {
          portalSupportLevel: "PUBLIC_FORM_INSPECTED",
          portalCompatibilityNote:
            "Inspected public form fields from career page. Review and approve each draft before filling manually on the portal.",
          captchaOrLoginDetected: false,
          questions: formQuestions
        };
      }
    }
  } catch {
    // Non-fatal fallback
  }

  return {
    portalSupportLevel: "MANUAL_ASSISTED",
    portalCompatibilityNote:
      "This portal does not expose a standardized public question schema. Standard role-specific preparation answers are drafted below, and you can paste custom questions to generate answers.",
    captchaOrLoginDetected: false,
    questions: fallbackQuestions
  };
}

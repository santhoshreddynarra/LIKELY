import type {
  ApplicationQuestionDraft,
  AutofillBundle,
  AutofillFieldMapping,
  PortalSupportLevel
} from "@likely/shared";

export function buildSafeAutofillBundle(args: {
  portalSupportLevel: PortalSupportLevel;
  portalUrl: string;
  captchaOrLoginDetected: boolean;
  questions: ApplicationQuestionDraft[];
  studentName: string;
  studentEmail: string;
  phone: string | null;
  linkedinUrl: string | null;
  githubUrl: string | null;
  portfolioUrl: string | null;
}): AutofillBundle {
  const {
    portalSupportLevel,
    portalUrl,
    captchaOrLoginDetected,
    questions,
    studentName,
    studentEmail,
    phone,
    linkedinUrl,
    githubUrl,
    portfolioUrl
  } = args;

  const fieldMappings: AutofillFieldMapping[] = [];

  for (const q of questions) {
    if (q.answer.trim()) {
      fieldMappings.push({
        fieldName: q.fieldName,
        label: q.prompt,
        value: q.answer,
        approved: q.approved,
        source: q.source
      });
    }
  }

  const addIfMissing = (fieldName: string, label: string, val: string | null) => {
    if (!val?.trim()) return;
    if (
      fieldMappings.some(
        (m) => m.fieldName.toLowerCase() === fieldName.toLowerCase()
      )
    ) {
      return;
    }
    fieldMappings.push({
      fieldName,
      label,
      value: val.trim(),
      approved: true,
      source: "VERIFIED_PROFILE"
    });
  };

  addIfMissing("name", "Full Name", studentName);
  addIfMissing("email", "Email Address", studentEmail);
  addIfMissing("phone", "Phone Number", phone);
  addIfMissing("urls[LinkedIn]", "LinkedIn Profile", linkedinUrl);
  addIfMissing("urls[GitHub]", "GitHub Profile", githubUrl);
  addIfMissing("urls[Portfolio]", "Portfolio URL", portfolioUrl);

  // Build query-parameter prefill URL strictly for official Lever postings without CAPTCHA bypass
  let prefillUrl: string | null = null;
  if (!captchaOrLoginDetected && portalSupportLevel === "LEVER_SCHEMA") {
    try {
      const parsed = new URL(portalUrl);
      if (parsed.hostname.toLowerCase().includes("jobs.lever.co")) {
        const cleanPath = parsed.pathname.replace(/\/+$/, "");
        const applyPath = cleanPath.endsWith("/apply")
          ? cleanPath
          : `${cleanPath}/apply`;
        const target = new URL(`${parsed.origin}${applyPath}`);
        if (studentName.trim()) target.searchParams.set("name", studentName.trim());
        if (studentEmail.trim()) target.searchParams.set("email", studentEmail.trim());
        if (phone?.trim()) target.searchParams.set("phone", phone.trim());
        if (linkedinUrl?.trim()) {
          target.searchParams.set("urls[LinkedIn]", linkedinUrl.trim());
        }
        if (githubUrl?.trim()) {
          target.searchParams.set("urls[GitHub]", githubUrl.trim());
        }
        if (portfolioUrl?.trim()) {
          target.searchParams.set("urls[Portfolio]", portfolioUrl.trim());
        }
        prefillUrl = target.toString();
      }
    } catch {
      prefillUrl = null;
    }
  }

  const supported =
    !captchaOrLoginDetected && portalSupportLevel !== "MANUAL_ASSISTED";

  const compatibilityNotice = captchaOrLoginDetected
    ? "Portal uses authentication or CAPTCHA verification. Autofill is restricted to safe clipboard copying — open and complete the portal manually."
    : portalSupportLevel === "GREENHOUSE_API_SCHEMA"
      ? "Greenhouse questions extracted cleanly. Copy reviewed answers below or fill them alongside your resume on the Greenhouse page."
      : portalSupportLevel === "LEVER_SCHEMA"
        ? "Lever contact/link prefill URL generated below. Review all fields and custom questions on Lever before submitting."
        : portalSupportLevel === "PUBLIC_FORM_INSPECTED"
          ? "Public form fields inspected. Verify values and submit manually on the career page."
          : "Automated portal autofill is unavailable for this site; Likely provides copy-ready verified answers while you complete submission directly.";

  return {
    portalSupportLevel,
    supported,
    portalUrl,
    compatibilityNotice,
    safetyGuarantee:
      "Likely never submits applications automatically and never bypasses CAPTCHAs, login walls, or anti-bot protections. You perform final confirmation and submission.",
    prefillUrl,
    fieldMappings
  };
}

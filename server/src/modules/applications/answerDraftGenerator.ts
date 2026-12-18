import type {
  ApplicationQuestionDraft,
  StructuredResumeData
} from "@likely/shared";
import type {
  ComputedJobMatch,
  MatchJobInput,
  MatchStudentInput
} from "../matching/matching.engine";
import type { ExtractedPortalQuestion } from "./questionExtractor";

export interface DraftAnswerContext {
  fullName: string;
  email: string;
  phone: string | null;
  linkedinUrl: string | null;
  githubUrl: string | null;
  portfolioUrl: string | null;
  student: MatchStudentInput;
  selectedResume: {
    id: string;
    title: string;
    parsedData: StructuredResumeData | null;
    reviewedData: StructuredResumeData | null;
    parsedSkills: string[];
  } | null;
  job: MatchJobInput & { companyName: string };
  match: ComputedJobMatch;
}

function splitName(fullName: string): { firstName: string; lastName: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: "", lastName: "" };
  if (parts.length === 1) return { firstName: parts[0]!, lastName: "" };
  return {
    firstName: parts[0]!,
    lastName: parts.slice(1).join(" ")
  };
}

function formatVerifiedEducation(ctx: DraftAnswerContext): {
  text: string;
  used: string[];
  missing: string[];
} {
  const resumeData =
    ctx.selectedResume?.reviewedData ?? ctx.selectedResume?.parsedData ?? null;
  const edu = resumeData?.education[0] ?? null;

  const degree = ctx.student.profile?.degree ?? edu?.degree ?? null;
  const branch = ctx.student.profile?.branch ?? edu?.branch ?? null;
  const college = ctx.student.profile?.collegeName ?? edu?.institution ?? null;
  const gradYear =
    ctx.student.profile?.graduationYear ??
    resumeData?.graduationYear ??
    edu?.graduationYear ??
    null;
  const cgpa = ctx.student.profile?.cgpa ?? edu?.cgpa ?? null;

  const used: string[] = [];
  const missing: string[] = [];

  if (degree) used.push(`Degree: ${degree}`);
  else missing.push("Degree");

  if (branch) used.push(`Branch: ${branch}`);
  if (college) used.push(`College: ${college}`);
  else missing.push("College/University");

  if (gradYear) used.push(`Batch: ${gradYear}`);
  else missing.push("Graduation Year");

  if (cgpa !== null) used.push(`CGPA: ${cgpa}`);

  const program = [degree, branch].filter(Boolean).join(" in ") || "Student";
  const parts = [program];
  if (college) parts.push(`at ${college}`);
  if (gradYear) parts.push(`(Class of ${gradYear})`);
  if (cgpa !== null) parts.push(`with CGPA ${cgpa}`);

  return {
    text: used.length > 0 ? parts.join(" ") : "",
    used,
    missing
  };
}

export function generateDraftForQuestion(
  question: ExtractedPortalQuestion,
  ctx: DraftAnswerContext
): ApplicationQuestionDraft {
  const lowerPrompt = question.prompt.toLowerCase();
  const lowerField = question.fieldName.toLowerCase();
  const combined = `${lowerPrompt} ${lowerField}`;

  const resumeData =
    ctx.selectedResume?.reviewedData ?? ctx.selectedResume?.parsedData ?? null;
  const usedFacts: string[] = [];
  const missingFacts: string[] = [];
  let answer = "";

  const { firstName, lastName } = splitName(ctx.fullName);

  // 1. Direct identity / contact / URL fields
  if (/\bfirst[_\s]?name\b/.test(combined)) {
    answer = firstName;
    if (firstName) usedFacts.push("User fullName (first name)");
  } else if (/\blast[_\s]?name\b/.test(combined)) {
    answer = lastName;
    if (lastName) usedFacts.push("User fullName (last name)");
    else missingFacts.push("Last name");
  } else if (
    question.type === "EMAIL" ||
    /\be-?mail\b/.test(combined)
  ) {
    answer = ctx.email;
    usedFacts.push(`Registered email (${ctx.email})`);
  } else if (/\bfull[_\s]?name\b|\byour name\b/.test(combined) || combined.trim() === "name") {
    answer = ctx.fullName;
    usedFacts.push("User fullName");
  } else if (/\bphone\b|\bmobile\b|\bcontact\b/.test(combined)) {
    answer = ctx.phone ?? "";
    if (ctx.phone) usedFacts.push("Profile phone number");
    else missingFacts.push("Phone number");
  } else if (/\blinkedin\b/.test(combined)) {
    answer = ctx.linkedinUrl ?? "";
    if (ctx.linkedinUrl) usedFacts.push("Profile LinkedIn URL");
    else missingFacts.push("LinkedIn URL");
  } else if (/\bgithub\b/.test(combined)) {
    answer = ctx.githubUrl ?? "";
    if (ctx.githubUrl) usedFacts.push("Profile GitHub URL");
    else missingFacts.push("GitHub URL");
  } else if (/\bportfolio\b|\bwebsite\b/.test(combined)) {
    answer = ctx.portfolioUrl ?? "";
    if (ctx.portfolioUrl) usedFacts.push("Profile Portfolio URL");
    else missingFacts.push("Portfolio URL");
  } else if (/\bcgpa\b|\bgpa\b/.test(combined)) {
    const cgpa = ctx.student.profile?.cgpa ?? resumeData?.education[0]?.cgpa ?? null;
    if (cgpa !== null) {
      answer = String(cgpa);
      usedFacts.push(`Verified CGPA (${cgpa})`);
    } else {
      missingFacts.push("CGPA");
    }
  } else if (/\bcollege\b|\buniversity\b|\binstitute\b|\beducation\b|\bdegree\b/.test(combined)) {
    const eduInfo = formatVerifiedEducation(ctx);
    answer = eduInfo.text;
    usedFacts.push(...eduInfo.used);
    missingFacts.push(...eduInfo.missing);
  } else if (/\bgraduat|\bbatch\b|\bpassout\b|\byear\b/.test(combined) && !/\bexperience\b/.test(combined)) {
    const gradYear =
      ctx.student.profile?.graduationYear ?? resumeData?.graduationYear ?? null;
    if (gradYear) {
      answer = `Expected graduation: ${gradYear}. Currently available for ${ctx.job.opportunityType === "INTERNSHIP" ? "internship" : "full-time"} opportunities in ${ctx.job.location} (${ctx.job.workMode}).`;
      usedFacts.push(`Graduation batch ${gradYear}`);
    } else {
      missingFacts.push("Graduation year");
    }
  } else if (/\brelocat|\bavailab|\blocation\b|\bnotice\b|\bwork\s*mode\b/.test(combined)) {
    const gradYear =
      ctx.student.profile?.graduationYear ?? resumeData?.graduationYear ?? null;
    const city = ctx.student.profile?.city ?? null;
    const parts: string[] = [];
    if (gradYear) {
      parts.push(`Class of ${gradYear} student`);
      usedFacts.push(`Graduation batch ${gradYear}`);
    }
    if (city) {
      parts.push(`currently based in ${city}`);
      usedFacts.push(`Current city (${city})`);
    }
    parts.push(
      `available for this ${ctx.job.workMode.toLowerCase()} role (${ctx.job.location}).`
    );
    answer = parts.join(", ");
  } else if (/\bproject\b|\bexperience\b|\bbackground\b|\bskill\b|\btechnolog|\bworked\b/.test(combined)) {
    // Concise, fact-grounded project & experience summary
    const exp = resumeData?.experience[0];
    const proj = resumeData?.projects[0];
    const matched = ctx.match.matchedSkills.slice(0, 4);
    const sentences: string[] = [];

    if (matched.length > 0) {
      sentences.push(
        `My hands-on stack for ${ctx.job.title} includes ${matched.join(", ")}.`
      );
      usedFacts.push(`Matched skills: ${matched.join(", ")}`);
    } else {
      const ownSkills = (ctx.student.profile?.skills ?? []).slice(0, 4);
      if (ownSkills.length > 0) {
        sentences.push(`My core technical skills include ${ownSkills.join(", ")}.`);
        usedFacts.push(`Profile skills: ${ownSkills.join(", ")}`);
      } else {
        missingFacts.push("Technical skills or parsed resume projects");
      }
    }

    if (proj) {
      const tech = proj.technologies.slice(0, 3).join(", ");
      const desc = proj.description ? ` — ${proj.description}` : "";
      sentences.push(
        `In my project "${proj.title}"${tech ? ` (${tech})` : ""}${desc.endsWith(".") ? desc : `${desc}.`}`
      );
      usedFacts.push(`Resume project: ${proj.title}`);
    } else if (exp) {
      const org = exp.organization ? ` at ${exp.organization}` : "";
      sentences.push(
        `Previously worked as ${exp.role}${org}${exp.duration ? ` (${exp.duration})` : ""}.`
      );
      usedFacts.push(`Resume experience: ${exp.role}`);
    }

    answer = sentences.join(" ");
  } else if (/\bwhy\b|\binterest|\bmotivat|\brole\b|\bcompany\b|\bfit\b/.test(combined)) {
    // Concise, role-specific "Why this role/company" strictly using verified profile & resume facts
    const edu = formatVerifiedEducation(ctx);
    const matched = ctx.match.matchedSkills.slice(0, 4);
    const proj = resumeData?.projects[0];
    const exp = resumeData?.experience[0];

    const sentences: string[] = [];
    const intro = edu.text
      ? `As a ${edu.text}, I am excited to apply for ${ctx.job.title} at ${ctx.job.companyName}.`
      : `I am applying for the ${ctx.job.title} role at ${ctx.job.companyName}.`;
    sentences.push(intro);
    usedFacts.push(...edu.used);

    if (matched.length > 0) {
      sentences.push(
        `My verified experience with ${matched.join(", ")} aligns directly with your core stack.`
      );
      usedFacts.push(`Matched skills: ${matched.join(", ")}`);
    }

    if (proj) {
      sentences.push(
        `Building "${proj.title}" gave me practical experience directly relevant to this team.`
      );
      usedFacts.push(`Project: ${proj.title}`);
    } else if (exp) {
      sentences.push(
        `My experience as ${exp.role}${exp.organization ? ` at ${exp.organization}` : ""} prepared me to contribute quickly.`
      );
      usedFacts.push(`Experience: ${exp.role}`);
    }

    if (usedFacts.length === 0) {
      missingFacts.push("Profile academics or resume project/skills");
    }
    answer = sentences.join(" ");
  } else if (question.type === "BOOLEAN" || /\beligible\b|\bauthoriz|\bbacklog|\bstudent\b/.test(combined)) {
    if (/\bbacklog\b/.test(combined) && ctx.student.profile) {
      answer =
        ctx.student.profile.activeBacklogs === 0
          ? "Yes — 0 active backlogs."
          : `No — ${ctx.student.profile.activeBacklogs} active backlog(s).`;
      usedFacts.push(`Active backlogs: ${ctx.student.profile.activeBacklogs}`);
    } else if (/\beligible\b/.test(combined)) {
      if (ctx.match.eligibilityStatus === "ELIGIBLE") {
        answer = "Yes, I meet the stated academic and batch requirements.";
        usedFacts.push("Hard eligibility status: ELIGIBLE");
      } else {
        missingFacts.push("Confirm eligibility manually");
      }
    }
  } else {
    // Generic fallback prompt or custom prompt with no direct template hit:
    const matched = ctx.match.matchedSkills.slice(0, 4);
    const edu = formatVerifiedEducation(ctx);
    if (matched.length > 0 || edu.text) {
      const bits: string[] = [];
      if (edu.text) bits.push(edu.text);
      if (matched.length > 0) bits.push(`Relevant skills: ${matched.join(", ")}`);
      answer = `${bits.join(". ")}. Applying for ${ctx.job.title} at ${ctx.job.companyName}.`;
      usedFacts.push(...edu.used);
      if (matched.length > 0) usedFacts.push(`Matched skills: ${matched.join(", ")}`);
    } else {
      missingFacts.push("Complete profile or resume details for tailored draft");
    }
  }

  return {
    id: question.id,
    prompt: question.prompt,
    fieldName: question.fieldName,
    type: question.type,
    required: question.required,
    options: question.options,
    source: question.source,
    answer: answer.trim(),
    approved: false, // Student must ALWAYS review & confirm every answer
    editedByUser: false,
    usedFacts: Array.from(new Set(usedFacts)),
    missingFacts: Array.from(new Set(missingFacts))
  };
}

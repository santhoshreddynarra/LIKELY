import crypto from "node:crypto";
import type {
  EligibilityStatus,
  HardEligibilityCheck,
  JobStatus,
  MatchExplanation,
  OpportunityType,
  ResumeParseStatus,
  ScoreComponentBreakdown,
  StructuredResumeData,
  WorkMode
} from "@likely/shared";
import {
  canonicalizeBranch,
  canonicalizeSkill,
  doesDegreeSatisfyRequirement,
  estimateExperienceYearsFromResume,
  extractLocationGroups,
  findRelatedSkillMatch
} from "./matching.normalization";
import { computeSemanticTextSimilarity } from "./semanticSimilarity";

export interface MatchStudentInput {
  userId: string;
  profile: {
    collegeName: string | null;
    degree: string | null;
    branch: string | null;
    graduationYear: number | null;
    cgpa: number | null;
    activeBacklogs: number;
    city: string | null;
    state: string | null;
    skills: string[];
    updatedAt?: Date;
  } | null;
  preference: {
    preferredRoles: string[];
    preferredTypes: OpportunityType[];
    preferredWorkModes: WorkMode[];
    preferredLocations: string[];
    updatedAt?: Date;
  } | null;
  primaryResume: {
    id: string;
    title: string;
    parseStatus: ResumeParseStatus;
    parsedSkills: string[];
    parsedData: StructuredResumeData | null;
    reviewedData: StructuredResumeData | null;
    extractedText: string | null;
    isReviewed: boolean;
    updatedAt?: Date;
  } | null;
}

export interface MatchJobInput {
  id: string;
  title: string;
  opportunityType: OpportunityType;
  workMode: WorkMode;
  status: JobStatus;
  location: string;
  isIndiaRemote: boolean;
  minCgpa: number | null;
  maxActiveBacklogs: number | null;
  eligibleBranches: string[];
  eligibleDegrees: string[];
  eligibleGradYears: number[];
  description: string;
  eligibilityNotes: string | null;
  deadlineAt: Date | null;
  skills: Array<{
    name: string;
    normalizedName: string;
    isRequired: boolean;
  }>;
  updatedAt?: Date;
}

export interface ComputedJobMatch {
  jobId: string;
  userId: string;
  resumeId: string | null;
  eligibilityStatus: EligibilityStatus;
  overallScore: number;
  skillScore: number;
  educationScore: number;
  roleScore: number;
  locationScore: number;
  semanticSimilarity: number;
  matchedSkills: string[];
  missingRequiredSkills: string[];
  preferredSkills: string[];
  explanation: MatchExplanation;
  studentSnapshotHash: string;
  jobSnapshotHash: string;
}

interface ParsedJobExperienceConstraint {
  minYears: number | null;
  explicitlyFresherFriendly: boolean;
}

interface ParsedJobRestrictions {
  tierRestriction: "IIT_NIT_IIIT" | null;
  manualVerificationNotes: string[];
}

const EXPERIENCE_RANGE_RE =
  /\b(\d+(?:\.\d+)?)\s*(?:-|to|–)\s*(\d+(?:\.\d+)?)\s*\+?\s*years?\s+(?:of\s+)?(?:relevant\s+|full[- ]time\s+|work\s+|software\s+|industry\s+)?experience\b/i;
const EXPERIENCE_MIN_RE =
  /\b(?:at\s+least|minimum|min\.?|requires?)\s+(\d+(?:\.\d+)?)\+?\s*years?\s+(?:of\s+)?(?:relevant\s+|full[- ]time\s+|work\s+|software\s+|industry\s+)?experience\b|\b(\d+(?:\.\d+)?)\+\s*years?\s+(?:of\s+)?(?:relevant\s+|full[- ]time\s+|work\s+|software\s+|industry\s+)?experience\b/i;
const CGPA_TEXT_RE =
  /(?:cgpa|gpa)\s*(?:>=|≥|of|above|min(?:imum)?|:)?\s*(\d(?:\.\d{1,2})?)/i;
const BACKLOG_ZERO_RE =
  /\b(?:no|zero|0)\s+active\s+backlogs?\b/i;
const BACKLOG_MAX_RE =
  /\bmax(?:imum)?\s*(\d+)\s*(?:active\s+)?backlogs?\b/i;

function extractExperienceConstraint(text: string): ParsedJobExperienceConstraint {
  const lower = text.toLowerCase();
  const explicitlyFresherFriendly =
    /\b(freshers?|no prior experience|0[\s-]*1\s*years?|entry[\s-]*level|campus)\b/i.test(
      lower
    );

  const rangeMatch = text.match(EXPERIENCE_RANGE_RE);
  if (rangeMatch?.[1]) {
    const low = Number(rangeMatch[1]);
    if (Number.isFinite(low)) {
      return {
        minYears: low > 0 ? low : null,
        explicitlyFresherFriendly: explicitlyFresherFriendly || low === 0
      };
    }
  }

  const minMatch = text.match(EXPERIENCE_MIN_RE);
  const rawNum = minMatch?.[1] ?? minMatch?.[2];
  if (rawNum) {
    const val = Number(rawNum);
    if (Number.isFinite(val) && val > 0) {
      return { minYears: val, explicitlyFresherFriendly };
    }
  }

  return { minYears: null, explicitlyFresherFriendly };
}

function extractTextRestrictions(
  description: string,
  eligibilityNotes: string | null
): ParsedJobRestrictions {
  const combined = `${eligibilityNotes ?? ""}\n${description}`;
  let tierRestriction: "IIT_NIT_IIIT" | null = null;
  const manualVerificationNotes: string[] = [];

  if (
    /\b(?:only|strictly)\b[^.\n]{0,40}\b(?:iit|nit|iiit|bits)\b|\b(?:iit|nit|iiit|bits)\b[^.\n]{0,30}\bonly\b/i.test(
      combined
    )
  ) {
    tierRestriction = "IIT_NIT_IIIT";
  }

  if (/\b(?:female|women)\s+candidates?\s+only\b|\bdiversity\s+hiring\s+only\b/i.test(combined)) {
    manualVerificationNotes.push(
      "Posting mentions candidate diversity criteria not collected in Likely profiles."
    );
  }

  if (/\b(?:10th|12th|hsc|ssc)\b[^.\n]{0,35}\b\d{2}\s*%/i.test(combined)) {
    manualVerificationNotes.push(
      "Posting mentions 10th/12th board percentage criteria not stored in Likely profiles."
    );
  }

  return { tierRestriction, manualVerificationNotes };
}

function doesCollegeLookLikePremierTechInstitute(collegeName: string): boolean {
  return /\b(?:iit|nit|iiit|bits\s+pilani|indian\s+institute\s+of\s+technology|national\s+institute\s+of\s+technology|indian\s+institute\s+of\s+information\s+technology|birla\s+institute\s+of\s+technology\s+and\s+science)\b/i.test(
    collegeName
  );
}

function getEffectiveResumeData(
  resume: MatchStudentInput["primaryResume"]
): StructuredResumeData | null {
  if (!resume) return null;
  if (resume.parseStatus === "SCANNED_PDF" && !resume.isReviewed) {
    return null;
  }
  return resume.reviewedData ?? resume.parsedData ?? null;
}

export function computeStudentMatchHash(student: MatchStudentInput): string {
  const resumeData = getEffectiveResumeData(student.primaryResume);
  const payload = {
    profile: student.profile
      ? {
          collegeName: student.profile.collegeName,
          degree: student.profile.degree,
          branch: student.profile.branch,
          graduationYear: student.profile.graduationYear,
          cgpa: student.profile.cgpa,
          activeBacklogs: student.profile.activeBacklogs,
          city: student.profile.city,
          state: student.profile.state,
          skills: [...student.profile.skills].sort()
        }
      : null,
    preference: student.preference
      ? {
          preferredRoles: [...student.preference.preferredRoles].sort(),
          preferredTypes: [...student.preference.preferredTypes].sort(),
          preferredWorkModes: [...student.preference.preferredWorkModes].sort(),
          preferredLocations: [...student.preference.preferredLocations].sort()
        }
      : null,
    primaryResume: student.primaryResume
      ? {
          id: student.primaryResume.id,
          parseStatus: student.primaryResume.parseStatus,
          isReviewed: student.primaryResume.isReviewed,
          parsedSkills: [...student.primaryResume.parsedSkills].sort(),
          resumeData
        }
      : null
  };

  return crypto.createHash("sha256").update(JSON.stringify(payload)).digest("hex");
}

export function computeJobMatchHash(job: MatchJobInput): string {
  const payload = {
    title: job.title,
    opportunityType: job.opportunityType,
    workMode: job.workMode,
    status: job.status,
    location: job.location,
    isIndiaRemote: job.isIndiaRemote,
    minCgpa: job.minCgpa,
    maxActiveBacklogs: job.maxActiveBacklogs,
    eligibleBranches: [...job.eligibleBranches].sort(),
    eligibleDegrees: [...job.eligibleDegrees].sort(),
    eligibleGradYears: [...job.eligibleGradYears].sort((a, b) => a - b),
    description: job.description,
    eligibilityNotes: job.eligibilityNotes,
    deadlineAt: job.deadlineAt ? job.deadlineAt.toISOString() : null,
    skills: [...job.skills]
      .map((s) => `${s.normalizedName}:${s.isRequired}`)
      .sort()
  };

  return crypto.createHash("sha256").update(JSON.stringify(payload)).digest("hex");
}

function buildStudentSkillMap(
  student: MatchStudentInput,
  resumeData: StructuredResumeData | null
): Map<string, string> {
  const map = new Map<string, string>();
  const combined = [
    ...(student.profile?.skills ?? []),
    ...(resumeData?.skills ?? []),
    ...(resumeData?.technologies ?? []),
    ...(student.primaryResume?.parsedSkills ?? [])
  ];

  for (const raw of combined) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const canonical = canonicalizeSkill(trimmed);
    if (!map.has(canonical)) {
      map.set(canonical, trimmed);
    }
  }
  return map;
}

export function evaluateStudentJobMatch(
  student: MatchStudentInput,
  job: MatchJobInput,
  now: Date = new Date()
): ComputedJobMatch {
  const resumeData = getEffectiveResumeData(student.primaryResume);
  const primaryEdu = resumeData?.education[0] ?? null;

  const studentGradYear =
    student.profile?.graduationYear ??
    resumeData?.graduationYear ??
    primaryEdu?.graduationYear ??
    null;
  const studentDegree = student.profile?.degree ?? primaryEdu?.degree ?? null;
  const studentBranch = student.profile?.branch ?? primaryEdu?.branch ?? null;
  const studentCgpa = student.profile?.cgpa ?? primaryEdu?.cgpa ?? null;
  const studentCollege =
    student.profile?.collegeName ?? primaryEdu?.institution ?? null;
  const studentBacklogs = student.profile ? student.profile.activeBacklogs : null;
  const studentExperienceYears = resumeData
    ? estimateExperienceYearsFromResume(resumeData.experience, now)
    : null;

  const combinedText = `${job.title}\n${job.eligibilityNotes ?? ""}\n${job.description}`;

  // Effective academic/constraint cutoffs (structured fields win, fallback to explicit notes)
  let effectiveMinCgpa = job.minCgpa;
  if (effectiveMinCgpa === null && job.eligibilityNotes) {
    const cgpaMatch = job.eligibilityNotes.match(CGPA_TEXT_RE);
    if (cgpaMatch?.[1]) {
      const parsed = Number(cgpaMatch[1]);
      if (parsed > 0 && parsed <= 10) effectiveMinCgpa = parsed;
    }
  }

  let effectiveMaxBacklogs = job.maxActiveBacklogs;
  if (effectiveMaxBacklogs === null && job.eligibilityNotes) {
    if (BACKLOG_ZERO_RE.test(job.eligibilityNotes)) {
      effectiveMaxBacklogs = 0;
    } else {
      const maxMatch = job.eligibilityNotes.match(BACKLOG_MAX_RE);
      if (maxMatch?.[1]) {
        effectiveMaxBacklogs = Number(maxMatch[1]);
      }
    }
  }

  const expConstraint = extractExperienceConstraint(combinedText);
  const restrictions = extractTextRestrictions(job.description, job.eligibilityNotes);

  // ---------------------------------------------------------------------------
  // A. HARD ELIGIBILITY EVALUATION
  // ---------------------------------------------------------------------------
  const hardChecks: HardEligibilityCheck[] = [];

  // 1. Graduation Year
  if (job.eligibleGradYears.length > 0) {
    if (studentGradYear === null) {
      hardChecks.push({
        criterion: "GRADUATION_YEAR",
        label: "Graduation Year",
        status: "UNKNOWN",
        statedOnJob: true,
        requiredValue: job.eligibleGradYears.join(", "),
        studentValue: "Not specified",
        detail: `Job requires batch ${job.eligibleGradYears.join(" / ")}, but your graduation year is missing.`
      });
    } else if (job.eligibleGradYears.includes(studentGradYear)) {
      hardChecks.push({
        criterion: "GRADUATION_YEAR",
        label: "Graduation Year",
        status: "MET",
        statedOnJob: true,
        requiredValue: job.eligibleGradYears.join(", "),
        studentValue: String(studentGradYear),
        detail: `Your ${studentGradYear} batch matches eligible batch (${job.eligibleGradYears.join(", ")}).`
      });
    } else {
      hardChecks.push({
        criterion: "GRADUATION_YEAR",
        label: "Graduation Year",
        status: "FAILED",
        statedOnJob: true,
        requiredValue: job.eligibleGradYears.join(", "),
        studentValue: String(studentGradYear),
        detail: `Ineligible batch: role targets ${job.eligibleGradYears.join(", ")}, your graduation year is ${studentGradYear}.`
      });
    }
  } else {
    hardChecks.push({
      criterion: "GRADUATION_YEAR",
      label: "Graduation Year",
      status: "UNKNOWN",
      statedOnJob: false,
      requiredValue: "Not specified",
      studentValue: studentGradYear ? String(studentGradYear) : "Not specified",
      detail: "Listing does not specify eligible graduation years."
    });
  }

  // 2. Degree
  if (job.eligibleDegrees.length > 0) {
    if (!studentDegree) {
      hardChecks.push({
        criterion: "DEGREE",
        label: "Degree",
        status: "UNKNOWN",
        statedOnJob: true,
        requiredValue: job.eligibleDegrees.join(", "),
        studentValue: "Not specified",
        detail: `Requires ${job.eligibleDegrees.join(" / ")}, but your degree is not provided.`
      });
    } else if (doesDegreeSatisfyRequirement(studentDegree, job.eligibleDegrees)) {
      hardChecks.push({
        criterion: "DEGREE",
        label: "Degree",
        status: "MET",
        statedOnJob: true,
        requiredValue: job.eligibleDegrees.join(", "),
        studentValue: studentDegree,
        detail: `${studentDegree} matches accepted degrees (${job.eligibleDegrees.join(", ")}).`
      });
    } else {
      hardChecks.push({
        criterion: "DEGREE",
        label: "Degree",
        status: "FAILED",
        statedOnJob: true,
        requiredValue: job.eligibleDegrees.join(", "),
        studentValue: studentDegree,
        detail: `Role requires ${job.eligibleDegrees.join(" / ")}, while your profile specifies ${studentDegree}.`
      });
    }
  } else {
    hardChecks.push({
      criterion: "DEGREE",
      label: "Degree",
      status: "UNKNOWN",
      statedOnJob: false,
      requiredValue: "Not specified",
      studentValue: studentDegree ?? "Not specified",
      detail: "Listing does not specify required degrees."
    });
  }

  // 3. Branch
  if (job.eligibleBranches.length > 0) {
    const normalizedJobBranches = job.eligibleBranches
      .map(canonicalizeBranch)
      .filter((v): v is string => Boolean(v));
    const allowsAllBranches = normalizedJobBranches.includes("ALL");

    if (allowsAllBranches) {
      hardChecks.push({
        criterion: "BRANCH",
        label: "Branch / Stream",
        status: "MET",
        statedOnJob: true,
        requiredValue: "All branches",
        studentValue: studentBranch ?? "Not specified",
        detail: "Open to students across all branches."
      });
    } else if (!studentBranch) {
      hardChecks.push({
        criterion: "BRANCH",
        label: "Branch / Stream",
        status: "UNKNOWN",
        statedOnJob: true,
        requiredValue: job.eligibleBranches.join(", "),
        studentValue: "Not specified",
        detail: `Requires ${job.eligibleBranches.join(", ")}, but your branch is not specified.`
      });
    } else {
      const studentBranchNorm = canonicalizeBranch(studentBranch);
      if (studentBranchNorm && normalizedJobBranches.includes(studentBranchNorm)) {
        hardChecks.push({
          criterion: "BRANCH",
          label: "Branch / Stream",
          status: "MET",
          statedOnJob: true,
          requiredValue: job.eligibleBranches.join(", "),
          studentValue: studentBranch,
          detail: `${studentBranch} matches eligible branches (${job.eligibleBranches.join(", ")}).`
        });
      } else {
        hardChecks.push({
          criterion: "BRANCH",
          label: "Branch / Stream",
          status: "FAILED",
          statedOnJob: true,
          requiredValue: job.eligibleBranches.join(", "),
          studentValue: studentBranch,
          detail: `Role requires branch ${job.eligibleBranches.join(", ")}, your profile specifies ${studentBranch}.`
        });
      }
    }
  } else {
    hardChecks.push({
      criterion: "BRANCH",
      label: "Branch / Stream",
      status: "UNKNOWN",
      statedOnJob: false,
      requiredValue: "Not specified",
      studentValue: studentBranch ?? "Not specified",
      detail: "Listing does not restrict by branch."
    });
  }

  // 4. Required Qualifications: Minimum CGPA
  if (effectiveMinCgpa !== null) {
    if (studentCgpa === null) {
      hardChecks.push({
        criterion: "MIN_CGPA",
        label: "Minimum CGPA",
        status: "UNKNOWN",
        statedOnJob: true,
        requiredValue: `>= ${effectiveMinCgpa}`,
        studentValue: "Not specified",
        detail: `Requires CGPA >= ${effectiveMinCgpa}, but your CGPA is not added yet.`
      });
    } else if (studentCgpa >= effectiveMinCgpa) {
      hardChecks.push({
        criterion: "MIN_CGPA",
        label: "Minimum CGPA",
        status: "MET",
        statedOnJob: true,
        requiredValue: `>= ${effectiveMinCgpa}`,
        studentValue: String(studentCgpa),
        detail: `Your CGPA (${studentCgpa}) meets the >= ${effectiveMinCgpa} cutoff.`
      });
    } else {
      hardChecks.push({
        criterion: "MIN_CGPA",
        label: "Minimum CGPA",
        status: "FAILED",
        statedOnJob: true,
        requiredValue: `>= ${effectiveMinCgpa}`,
        studentValue: String(studentCgpa),
        detail: `Your CGPA (${studentCgpa}) is below the required >= ${effectiveMinCgpa} cutoff.`
      });
    }
  } else {
    hardChecks.push({
      criterion: "MIN_CGPA",
      label: "Minimum CGPA",
      status: "UNKNOWN",
      statedOnJob: false,
      requiredValue: "Not specified",
      studentValue: studentCgpa !== null ? String(studentCgpa) : "Not specified",
      detail: "Listing does not state a minimum CGPA requirement."
    });
  }

  // 5. Required Qualifications: Active Backlogs
  const hasAcademicIdentity = Boolean(
    studentGradYear !== null ||
      studentDegree !== null ||
      studentBranch !== null ||
      studentCgpa !== null ||
      studentCollege !== null
  );

  if (effectiveMaxBacklogs !== null) {
    if (studentBacklogs === null) {
      hardChecks.push({
        criterion: "ACTIVE_BACKLOGS",
        label: "Active Backlogs",
        status: "UNKNOWN",
        statedOnJob: true,
        requiredValue: `<= ${effectiveMaxBacklogs}`,
        studentValue: "Not specified",
        detail: `Requires active backlogs <= ${effectiveMaxBacklogs}; profile record not saved yet.`
      });
    } else if (studentBacklogs > effectiveMaxBacklogs) {
      hardChecks.push({
        criterion: "ACTIVE_BACKLOGS",
        label: "Active Backlogs",
        status: "FAILED",
        statedOnJob: true,
        requiredValue: `<= ${effectiveMaxBacklogs}`,
        studentValue: String(studentBacklogs),
        detail: `Exceeds active backlog limit (${studentBacklogs} > ${effectiveMaxBacklogs} allowed).`
      });
    } else if (!hasAcademicIdentity) {
      hardChecks.push({
        criterion: "ACTIVE_BACKLOGS",
        label: "Active Backlogs",
        status: "UNKNOWN",
        statedOnJob: true,
        requiredValue: `<= ${effectiveMaxBacklogs}`,
        studentValue: "Unverified (profile incomplete)",
        detail: `Requires active backlogs <= ${effectiveMaxBacklogs}; add your academic details to confirm.`
      });
    } else {
      hardChecks.push({
        criterion: "ACTIVE_BACKLOGS",
        label: "Active Backlogs",
        status: "MET",
        statedOnJob: true,
        requiredValue: `<= ${effectiveMaxBacklogs}`,
        studentValue: String(studentBacklogs),
        detail: `Active backlogs (${studentBacklogs}) within allowed limit (<= ${effectiveMaxBacklogs}).`
      });
    }
  } else {
    hardChecks.push({
      criterion: "ACTIVE_BACKLOGS",
      label: "Active Backlogs",
      status: "UNKNOWN",
      statedOnJob: false,
      requiredValue: "Not specified",
      studentValue: studentBacklogs !== null ? String(studentBacklogs) : "Not specified",
      detail: "Listing does not specify an active backlog restriction."
    });
  }

  // 6. Experience Requirements
  if (expConstraint.minYears !== null) {
    if (studentExperienceYears === null) {
      hardChecks.push({
        criterion: "EXPERIENCE",
        label: "Experience Requirement",
        status: "UNKNOWN",
        statedOnJob: true,
        requiredValue: `${expConstraint.minYears}+ years`,
        studentValue: "No parsed resume",
        detail: `Posting requires ${expConstraint.minYears}+ years of experience; upload a resume to verify prior experience.`
      });
    } else if (studentExperienceYears >= expConstraint.minYears) {
      hardChecks.push({
        criterion: "EXPERIENCE",
        label: "Experience Requirement",
        status: "MET",
        statedOnJob: true,
        requiredValue: `${expConstraint.minYears}+ years`,
        studentValue: `${studentExperienceYears} yrs`,
        detail: `Estimated resume experience (${studentExperienceYears} yrs) meets the ${expConstraint.minYears}+ year requirement.`
      });
    } else {
      hardChecks.push({
        criterion: "EXPERIENCE",
        label: "Experience Requirement",
        status: "FAILED",
        statedOnJob: true,
        requiredValue: `${expConstraint.minYears}+ years`,
        studentValue: `${studentExperienceYears} yrs`,
        detail: `Role requires ${expConstraint.minYears}+ years of prior experience, whereas your resume reflects ${studentExperienceYears} years.`
      });
    }
  } else {
    hardChecks.push({
      criterion: "EXPERIENCE",
      label: "Experience Requirement",
      status: "UNKNOWN",
      statedOnJob: false,
      requiredValue: expConstraint.explicitlyFresherFriendly
        ? "0–1 yrs / Fresher"
        : "Not specified",
      studentValue:
        studentExperienceYears !== null ? `${studentExperienceYears} yrs` : "Not specified",
      detail: expConstraint.explicitlyFresherFriendly
        ? "Open to students and early-career freshers."
        : "No minimum years-of-experience requirement detected."
    });
  }

  // 7. Explicit Restrictions (deadlines, closed listing, college-tier/manual constraints)
  const isClosed =
    job.status === "EXPIRED" ||
    job.status === "ARCHIVED" ||
    job.status === "POSSIBLY_CLOSED";
  const deadlinePassed =
    job.deadlineAt !== null && job.deadlineAt.getTime() < now.getTime();

  if (isClosed || deadlinePassed) {
    hardChecks.push({
      criterion: "RESTRICTIONS",
      label: "Explicit Restrictions",
      status: "FAILED",
      statedOnJob: true,
      requiredValue: "Active & open before deadline",
      studentValue: deadlinePassed ? "Deadline passed" : job.status,
      detail: deadlinePassed
        ? "The stated application deadline for this role has passed."
        : `Listing status is ${job.status} and may no longer accept applications.`
    });
  } else if (restrictions.tierRestriction === "IIT_NIT_IIIT") {
    if (!studentCollege) {
      hardChecks.push({
        criterion: "RESTRICTIONS",
        label: "Explicit Restrictions",
        status: "UNKNOWN",
        statedOnJob: true,
        requiredValue: "IIT / NIT / IIIT / BITS only",
        studentValue: "College not specified",
        detail:
          "Posting restricts eligibility to IIT/NIT/IIIT/BITS institutes; add your college name to confirm."
      });
    } else if (doesCollegeLookLikePremierTechInstitute(studentCollege)) {
      hardChecks.push({
        criterion: "RESTRICTIONS",
        label: "Explicit Restrictions",
        status: "MET",
        statedOnJob: true,
        requiredValue: "IIT / NIT / IIIT / BITS only",
        studentValue: studentCollege,
        detail: `${studentCollege} matches the stated institute eligibility note.`
      });
    } else {
      hardChecks.push({
        criterion: "RESTRICTIONS",
        label: "Explicit Restrictions",
        status: "FAILED",
        statedOnJob: true,
        requiredValue: "IIT / NIT / IIIT / BITS only",
        studentValue: studentCollege,
        detail: `Posting states IIT/NIT/IIIT/BITS restriction; profile lists ${studentCollege}.`
      });
    }
  } else if (restrictions.manualVerificationNotes.length > 0) {
    hardChecks.push({
      criterion: "RESTRICTIONS",
      label: "Explicit Restrictions",
      status: "UNKNOWN",
      statedOnJob: true,
      requiredValue: "Additional posting restriction",
      studentValue: "Requires manual verification",
      detail: restrictions.manualVerificationNotes.join(" ")
    });
  } else {
    hardChecks.push({
      criterion: "RESTRICTIONS",
      label: "Explicit Restrictions",
      status: "UNKNOWN",
      statedOnJob: false,
      requiredValue: "None detected",
      studentValue: "Clear",
      detail: "No blocking deadline or additional restrictions detected."
    });
  }

  // Final Hard Eligibility Verdict
  const statedChecks = hardChecks.filter((c) => c.statedOnJob);
  const failedChecks = statedChecks.filter((c) => c.status === "FAILED");
  const metChecks = statedChecks.filter((c) => c.status === "MET");
  const unknownStatedChecks = statedChecks.filter((c) => c.status === "UNKNOWN");

  let eligibilityStatus: EligibilityStatus;
  let eligibilitySummary: string;

  if (failedChecks.length > 0) {
    eligibilityStatus = "INELIGIBLE";
    eligibilitySummary = `Ineligible: failed ${failedChecks.map((f) => f.label).join(", ")}.`;
  } else if (statedChecks.length === 0) {
    eligibilityStatus = "UNKNOWN";
    eligibilitySummary =
      "Eligibility unknown: listing does not state formal batch, degree, branch, CGPA, or experience requirements.";
  } else if (unknownStatedChecks.length === statedChecks.length) {
    eligibilityStatus = "UNKNOWN";
    eligibilitySummary =
      "Eligibility unknown: complete missing academic fields in your profile or resume to evaluate stated criteria.";
  } else if (unknownStatedChecks.length > 0) {
    eligibilityStatus = "POSSIBLY_ELIGIBLE";
    eligibilitySummary = `Possibly eligible: meets ${metChecks.length} of ${statedChecks.length} stated requirements (${unknownStatedChecks.map((u) => u.label).join(", ")} unverified).`;
  } else {
    eligibilityStatus = "ELIGIBLE";
    eligibilitySummary = `Eligible: satisfies all ${statedChecks.length} stated hard requirements.`;
  }

  // ---------------------------------------------------------------------------
  // B. RELEVANCE SCORE (40% Skills + 30% Education/Eligibility + 20% Role + 10% Location/WorkMode)
  // ---------------------------------------------------------------------------
  const studentSkillMap = buildStudentSkillMap(student, resumeData);

  const studentSemanticDoc = [
    ...(student.preference?.preferredRoles ?? []),
    ...Array.from(studentSkillMap.values()),
    studentDegree ?? "",
    studentBranch ?? "",
    ...(resumeData?.experience.map(
      (e) => `${e.role} ${e.organization ?? ""} ${e.highlights.join(" ")}`
    ) ?? []),
    ...(resumeData?.projects.map(
      (p) => `${p.title} ${p.technologies.join(" ")} ${p.description ?? ""}`
    ) ?? []),
    student.primaryResume?.extractedText
      ? student.primaryResume.extractedText.slice(0, 1200)
      : ""
  ]
    .filter(Boolean)
    .join(" ");

  const jobSemanticDoc = [
    job.title,
    job.skills.map((s) => s.name).join(" "),
    job.description.slice(0, 2000),
    job.eligibilityNotes ?? ""
  ]
    .filter(Boolean)
    .join(" ");

  const semanticSimilarity = computeSemanticTextSimilarity(
    studentSemanticDoc,
    jobSemanticDoc
  );

  // 1) Skill Match (40%)
  const requiredJobSkills = job.skills.filter((s) => s.isRequired);
  const preferredJobSkills = job.skills.filter((s) => !s.isRequired);

  const matchedSkills: string[] = [];
  const missingRequiredSkills: string[] = [];
  const matchedPreferredSkills: string[] = [];
  const preferredSkills = preferredJobSkills.map((s) => s.name);
  const relatedSkills: Array<{ requiredSkill: string; matchedVia: string }> = [];

  for (const req of requiredJobSkills) {
    const reqCanon = canonicalizeSkill(req.name || req.normalizedName);
    if (studentSkillMap.has(reqCanon)) {
      matchedSkills.push(req.name);
    } else {
      missingRequiredSkills.push(req.name);
      const related = findRelatedSkillMatch(reqCanon, studentSkillMap);
      if (related) {
        relatedSkills.push({ requiredSkill: req.name, matchedVia: related });
      }
    }
  }

  for (const pref of preferredJobSkills) {
    const prefCanon = canonicalizeSkill(pref.name || pref.normalizedName);
    if (studentSkillMap.has(prefCanon)) {
      matchedSkills.push(pref.name);
      matchedPreferredSkills.push(pref.name);
    }
  }

  let rawSkillPercent = 0;
  let skillSummary = "";
  if (studentSkillMap.size === 0 && !studentSemanticDoc.trim()) {
    rawSkillPercent = 0;
    skillSummary = "Add technical skills or upload a parsed resume to score skill alignment.";
  } else if (requiredJobSkills.length > 0) {
    const requiredMatches = matchedSkills.filter((s) =>
      requiredJobSkills.some((r) => r.name === s)
    ).length;
    const reqRatio =
      (requiredMatches + 0.35 * relatedSkills.length) / requiredJobSkills.length;
    const clampedReqRatio = Math.min(1, reqRatio);

    if (preferredJobSkills.length > 0) {
      const prefRatio = matchedPreferredSkills.length / preferredJobSkills.length;
      rawSkillPercent = Math.round(
        clampedReqRatio * 75 + prefRatio * 15 + semanticSimilarity * 10
      );
    } else {
      rawSkillPercent = Math.round(clampedReqRatio * 82 + semanticSimilarity * 18);
    }
    rawSkillPercent = Math.min(100, Math.max(0, rawSkillPercent));
    skillSummary = `Matched ${requiredMatches}/${requiredJobSkills.length} required skill(s)${
      relatedSkills.length > 0 ? ` (+${relatedSkills.length} closely related)` : ""
    }${
      preferredJobSkills.length > 0
        ? ` and ${matchedPreferredSkills.length}/${preferredJobSkills.length} preferred`
        : ""
    }.`;
  } else {
    rawSkillPercent = Math.round(Math.min(70, semanticSimilarity * 85));
    skillSummary =
      "Job did not specify structured skill tags; score reflects semantic similarity with role description.";
  }

  const skillScore = Math.round(rawSkillPercent * 0.4);

  // 2) Education & Eligibility Fit (30%)
  let rawEducationPercent = 0;
  let educationSummary = "";
  if (eligibilityStatus === "INELIGIBLE") {
    const nonFailedRatio =
      statedChecks.length > 0 ? metChecks.length / statedChecks.length : 0;
    rawEducationPercent = Math.max(0, Math.round(nonFailedRatio * 25));
    educationSummary = `Penalized for failing ${failedChecks.map((f) => f.label).join(", ")}.`;
  } else if (eligibilityStatus === "ELIGIBLE") {
    rawEducationPercent = 100;
    educationSummary = `Meets all ${statedChecks.length} stated academic & eligibility criteria.`;
  } else if (eligibilityStatus === "POSSIBLY_ELIGIBLE") {
    const ratio = metChecks.length / Math.max(1, statedChecks.length);
    rawEducationPercent = Math.round(45 + ratio * 40);
    educationSummary = `Matches ${metChecks.length}/${statedChecks.length} stated criteria; ${unknownStatedChecks.length} unverified.`;
  } else {
    const hasStudentAcademicInfo = Boolean(
      studentGradYear || studentDegree || studentBranch || studentCgpa !== null
    );
    rawEducationPercent = hasStudentAcademicInfo && statedChecks.length === 0 ? 45 : 20;
    educationSummary =
      statedChecks.length === 0
        ? "Job does not state academic eligibility cutoffs."
        : "Complete degree, branch, graduation year, or CGPA to confirm eligibility.";
  }

  const educationScore = Math.round(rawEducationPercent * 0.3);

  // 3) Role Relevance (20%)
  const prefTypes = student.preference?.preferredTypes ?? [];
  const prefRoles = student.preference?.preferredRoles ?? [];

  let typeFit = 18;
  if (prefTypes.length > 0) {
    typeFit = prefTypes.includes(job.opportunityType) ? 35 : 5;
  }

  let roleTitleAlignment = 0;
  const titleLower = job.title.toLowerCase();
  if (prefRoles.length > 0) {
    const roleDocs = prefRoles.join(" ");
    const directRoleHit = prefRoles.some((r) => {
      const words = r
        .toLowerCase()
        .split(/\s+/)
        .filter((w) => w.length >= 3 && !["engineer", "developer"].includes(w));
      return (
        titleLower.includes(r.toLowerCase()) ||
        words.some((w) => titleLower.includes(w))
      );
    });
    const roleSim = computeSemanticTextSimilarity(
      roleDocs,
      `${job.title} ${job.description.slice(0, 400)}`
    );
    roleTitleAlignment = directRoleHit
      ? Math.max(40, Math.round(roleSim * 45))
      : Math.round(roleSim * 40);
  } else {
    roleTitleAlignment = Math.round(semanticSimilarity * 30);
  }

  const expRoleText = (resumeData?.experience ?? [])
    .map((e) => e.role)
    .concat((resumeData?.projects ?? []).map((p) => p.title))
    .join(" ");
  const expSim = expRoleText
    ? computeSemanticTextSimilarity(expRoleText, `${job.title} ${job.description.slice(0, 400)}`)
    : semanticSimilarity * 0.7;

  const rawRolePercent = Math.min(
    100,
    Math.round(typeFit + roleTitleAlignment + expSim * 25)
  );
  const roleScore = Math.round(rawRolePercent * 0.2);

  const roleSummary =
    prefRoles.length > 0 || prefTypes.length > 0
      ? `Evaluated against target roles (${prefRoles.join(", ") || "any"}) and opportunity type (${job.opportunityType}).`
      : "Scored from resume experience/projects semantic similarity and listing type.";

  // 4) Location & Work Mode Preference (10%)
  const prefModes = student.preference?.preferredWorkModes ?? [];
  const prefLocations = student.preference?.preferredLocations ?? [];
  const fallbackProfileLoc = [student.profile?.city, student.profile?.state]
    .filter(Boolean)
    .join(", ");

  let workModeSub = 25;
  if (prefModes.length > 0) {
    if (prefModes.includes(job.workMode)) {
      workModeSub = 50;
    } else if (job.workMode === "REMOTE" || job.isIndiaRemote) {
      workModeSub = 30;
    } else {
      workModeSub = 5;
    }
  }

  let locationSub = 25;
  const candidateLocations =
    prefLocations.length > 0
      ? prefLocations
      : fallbackProfileLoc
        ? [fallbackProfileLoc]
        : [];

  if (job.workMode === "REMOTE" || job.isIndiaRemote) {
    if (
      candidateLocations.length === 0 ||
      candidateLocations.some((l) => extractLocationGroups(l).has("remote"))
    ) {
      locationSub = 50;
    } else {
      locationSub = 40;
    }
  } else if (candidateLocations.length > 0) {
    const jobGroups = extractLocationGroups(job.location);
    const studentGroups = new Set<string>();
    for (const loc of candidateLocations) {
      for (const g of extractLocationGroups(loc)) {
        studentGroups.add(g);
      }
    }
    const overlap = Array.from(jobGroups).some((g) => studentGroups.has(g));
    locationSub = overlap ? 50 : 10;
  }

  const rawLocationPercent = Math.min(100, Math.round(workModeSub + locationSub));
  const locationScore = Math.round(rawLocationPercent * 0.1);
  const locationSummary = `Job is ${job.location} (${job.workMode}); scored against your ${
    candidateLocations.length > 0 ? candidateLocations.join(", ") : "unspecified"
  } locations and ${prefModes.join(", ") || "unspecified"} work modes.`;

  const overallScore = skillScore + educationScore + roleScore + locationScore;

  const components: ScoreComponentBreakdown[] = [
    {
      key: "skills",
      label: "Skill Match",
      weightPercent: 40,
      weightedScore: skillScore,
      rawScorePercent: rawSkillPercent,
      summary: skillSummary
    },
    {
      key: "educationEligibility",
      label: "Education & Eligibility Fit",
      weightPercent: 30,
      weightedScore: educationScore,
      rawScorePercent: rawEducationPercent,
      summary: educationSummary
    },
    {
      key: "roleRelevance",
      label: "Role Relevance",
      weightPercent: 20,
      weightedScore: roleScore,
      rawScorePercent: rawRolePercent,
      summary: roleSummary
    },
    {
      key: "locationWorkMode",
      label: "Location & Work Mode",
      weightPercent: 10,
      weightedScore: locationScore,
      rawScorePercent: rawLocationPercent,
      summary: locationSummary
    }
  ];

  const highlights: string[] = [];
  const gaps: string[] = [];

  if (eligibilityStatus === "ELIGIBLE") {
    highlights.push("All stated hard eligibility rules pass.");
  }
  if (matchedSkills.length > 0) {
    highlights.push(`Matched skills: ${matchedSkills.slice(0, 6).join(", ")}`);
  }
  if (semanticSimilarity >= 0.35) {
    highlights.push(
      `Strong technical & role semantic alignment (${Math.round(semanticSimilarity * 100)}%).`
    );
  }
  for (const failed of failedChecks) {
    gaps.push(failed.detail);
  }
  for (const unknownCheck of unknownStatedChecks) {
    gaps.push(unknownCheck.detail);
  }
  if (missingRequiredSkills.length > 0) {
    gaps.push(
      `Missing required skills: ${missingRequiredSkills.join(", ")}`
    );
  }

  return {
    jobId: job.id,
    userId: student.userId,
    resumeId: student.primaryResume?.id ?? null,
    eligibilityStatus,
    overallScore,
    skillScore,
    educationScore,
    roleScore,
    locationScore,
    semanticSimilarity,
    matchedSkills,
    missingRequiredSkills,
    preferredSkills,
    explanation: {
      eligibilitySummary,
      hardChecks,
      components,
      matchedPreferredSkills,
      relatedSkills,
      semanticSimilarity,
      highlights,
      gaps,
      studentSourcesUsed: {
        hasProfile: Boolean(student.profile),
        primaryResumeId: student.primaryResume?.id ?? null,
        primaryResumeTitle: student.primaryResume?.title ?? null
      }
    },
    studentSnapshotHash: computeStudentMatchHash(student),
    jobSnapshotHash: computeJobMatchHash(job)
  };
}

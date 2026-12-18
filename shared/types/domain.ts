export type UserRole = "STUDENT" | "ADMIN";

export type OpportunityType = "INTERNSHIP" | "FRESHER_JOB";

export type WorkMode = "ONSITE" | "HYBRID" | "REMOTE";

export type JobStatus = "ACTIVE" | "EXPIRED" | "ARCHIVED" | "DRAFT";

export type SourceType = "COMPANY_CAREERS" | "JOB_BOARD" | "ATS_FEED" | "MANUAL";

export type FetchRunStatus = "PENDING" | "RUNNING" | "COMPLETED" | "FAILED";

export type ApplicationStatus =
  | "SAVED"
  | "REVIEWING"
  | "READY_TO_SUBMIT"
  | "SUBMITTED"
  | "INTERVIEWING"
  | "OFFERED"
  | "REJECTED"
  | "WITHDRAWN";

export type NotificationType =
  | "JOB_MATCH"
  | "DEADLINE_REMINDER"
  | "APPLICATION_UPDATE"
  | "SYSTEM";

export type JobHistoryAction =
  | "CREATED"
  | "UPDATED"
  | "EXPIRED"
  | "REOPENED"
  | "ARCHIVED";

export interface CompanySummary {
  id: string;
  name: string;
  slug: string;
  websiteUrl: string | null;
  logoUrl: string | null;
  industry: string | null;
  headquarters: string | null;
  isVerified: boolean;
}

export interface JobSkillSummary {
  id: string;
  name: string;
  normalizedName: string;
  isRequired: boolean;
}

export interface JobSummary {
  id: string;
  title: string;
  slug: string;
  opportunityType: OpportunityType;
  workMode: WorkMode;
  status: JobStatus;
  location: string;
  isIndiaRemote: boolean;
  stipendMin: number | null;
  stipendMax: number | null;
  ctcMinLpa: number | null;
  ctcMaxLpa: number | null;
  currency: string;
  durationMonths: number | null;
  minCgpa: number | null;
  maxActiveBacklogs: number | null;
  eligibleBranches: string[];
  eligibleDegrees: string[];
  eligibleGradYears: number[];
  description: string;
  eligibilityNotes: string | null;
  applyUrl: string;
  deadlineAt: string | null;
  postedAt: string | null;
  company: CompanySummary;
  skills: JobSkillSummary[];
}

export interface JobListQuery {
  page?: number;
  limit?: number;
  search?: string;
  opportunityType?: OpportunityType;
  workMode?: WorkMode;
  location?: string;
  gradYear?: number;
  branch?: string;
}

export interface StudentProfileSummary {
  id: string;
  userId: string;
  collegeName: string;
  degree: string;
  branch: string;
  graduationYear: number;
  cgpa: number | null;
  activeBacklogs: number;
  city: string | null;
  state: string | null;
  skills: string[];
}

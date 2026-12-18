import type { OpportunityType, WorkMode } from "@likely/shared";

export const DEGREE_OPTIONS = [
  "B.Tech",
  "B.E.",
  "MCA",
  "BCA",
  "B.Sc",
  "M.Tech",
  "M.Sc",
  "MBA",
  "Other"
];

export const BRANCH_OPTIONS = [
  "CSE",
  "IT",
  "ECE",
  "EEE",
  "AIML",
  "Data Science",
  "ME",
  "CE",
  "Other"
];

export const GRAD_YEAR_OPTIONS = [2024, 2025, 2026, 2027, 2028, 2029, 2030];

export const ROLE_SUGGESTIONS = [
  "Software Engineer",
  "Backend Engineer",
  "Frontend Engineer",
  "Full-Stack Developer",
  "Data Analyst",
  "ML Engineer",
  "DevOps / Cloud",
  "Product Analyst"
];

export const LOCATION_SUGGESTIONS = [
  "Bengaluru",
  "Hyderabad",
  "Pune",
  "Delhi NCR",
  "Mumbai",
  "Chennai",
  "Remote (India)"
];

export const SKILL_SUGGESTIONS = [
  "TypeScript",
  "React",
  "Node.js",
  "Python",
  "Java",
  "C++",
  "SQL",
  "PostgreSQL",
  "Docker"
];

export const OPPORTUNITY_TYPE_OPTIONS: Array<{
  value: OpportunityType;
  label: string;
  description: string;
}> = [
  {
    value: "INTERNSHIP",
    label: "Internships",
    description: "Summer, winter, or 6-month semester internships"
  },
  {
    value: "FRESHER_JOB",
    label: "Full-time / Fresher Roles",
    description: "Entry-level graduate & 0–1 year roles"
  }
];

export const WORK_MODE_OPTIONS: Array<{
  value: WorkMode;
  label: string;
  description: string;
}> = [
  {
    value: "REMOTE",
    label: "Remote",
    description: "Work from anywhere in India"
  },
  {
    value: "HYBRID",
    label: "Hybrid",
    description: "Mix of office & remote days"
  },
  {
    value: "ONSITE",
    label: "On-site",
    description: "Full-time at the office location"
  }
];

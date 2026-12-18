import type { JobSummary } from "@likely/shared";

export const SAMPLE_PREVIEW_OPPORTUNITIES: JobSummary[] = [
  {
    id: "preview-1",
    title: "Software Engineering Intern (Backend & APIs)",
    slug: "software-engineering-intern-razorflow-2027",
    opportunityType: "INTERNSHIP",
    workMode: "HYBRID",
    status: "ACTIVE",
    location: "Bengaluru, Karnataka",
    isIndiaRemote: false,
    stipendMin: 40000,
    stipendMax: 55000,
    ctcMinLpa: null,
    ctcMaxLpa: null,
    currency: "INR",
    durationMonths: 6,
    minCgpa: 7.0,
    maxActiveBacklogs: 0,
    eligibleBranches: ["CSE", "IT", "ECE", "EEE"],
    eligibleDegrees: ["B.Tech", "B.E.", "M.Tech", "MCA"],
    eligibleGradYears: [2026, 2027],
    description:
      "Work alongside platform engineers to build resilient TypeScript and PostgreSQL services for merchant payouts and reconciliation workflows.",
    eligibilityNotes:
      "Open to pre-final and final year students with 0 active backlogs and strong fundamentals in data structures, HTTP APIs, and relational databases.",
    applyUrl: "https://example.invalid/apply/razorflow-swe-intern",
    deadlineAt: new Date(Date.now() + 18 * 24 * 60 * 60 * 1000).toISOString(),
    postedAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
    company: {
      id: "comp-1",
      name: "Razorflow Payments",
      slug: "razorflow-payments",
      websiteUrl: null,
      logoUrl: null,
      industry: "Fintech Infrastructure",
      headquarters: "Bengaluru, Karnataka",
      isVerified: true
    },
    skills: [
      { id: "s1", name: "TypeScript", normalizedName: "typescript", isRequired: true },
      { id: "s2", name: "Node.js", normalizedName: "node.js", isRequired: true },
      { id: "s3", name: "PostgreSQL", normalizedName: "postgresql", isRequired: true },
      { id: "s4", name: "REST APIs", normalizedName: "rest-apis", isRequired: false }
    ]
  },
  {
    id: "preview-2",
    title: "Software Development Engineer I — Fresher",
    slug: "fresher-backend-engineer-kitegrid-2026",
    opportunityType: "FRESHER_JOB",
    workMode: "ONSITE",
    status: "ACTIVE",
    location: "Gurugram, Haryana",
    isIndiaRemote: false,
    stipendMin: null,
    stipendMax: null,
    ctcMinLpa: 10.5,
    ctcMaxLpa: 14.0,
    currency: "INR",
    durationMonths: null,
    minCgpa: 6.5,
    maxActiveBacklogs: 0,
    eligibleBranches: ["CSE", "IT", "ECE", "ME", "ALL"],
    eligibleDegrees: ["B.Tech", "B.E.", "MCA"],
    eligibleGradYears: [2025, 2026],
    description:
      "Join the core routing and order orchestration team. Focus on low-latency queue processing, Redis caching, and reliable API endpoints.",
    eligibilityNotes:
      "Open to 2025/2026 graduates across branches who demonstrate practical backend project experience.",
    applyUrl: "https://example.invalid/apply/kitegrid-sde1",
    deadlineAt: new Date(Date.now() + 12 * 24 * 60 * 60 * 1000).toISOString(),
    postedAt: new Date(Date.now() - 4 * 24 * 60 * 60 * 1000).toISOString(),
    company: {
      id: "comp-2",
      name: "Kitegrid Logistics",
      slug: "kitegrid-logistics",
      websiteUrl: null,
      logoUrl: null,
      industry: "Supply Chain & Commerce",
      headquarters: "Gurugram, Haryana",
      isVerified: true
    },
    skills: [
      { id: "s5", name: "Node.js", normalizedName: "node.js", isRequired: true },
      { id: "s6", name: "Redis", normalizedName: "redis", isRequired: true },
      { id: "s7", name: "PostgreSQL", normalizedName: "postgresql", isRequired: true },
      { id: "s8", name: "Docker", normalizedName: "docker", isRequired: false }
    ]
  },
  {
    id: "preview-3",
    title: "Frontend Engineering Intern (React + TypeScript)",
    slug: "frontend-product-intern-vervestack-remote",
    opportunityType: "INTERNSHIP",
    workMode: "REMOTE",
    status: "ACTIVE",
    location: "Remote (India)",
    isIndiaRemote: true,
    stipendMin: 30000,
    stipendMax: 35000,
    ctcMinLpa: null,
    ctcMaxLpa: null,
    currency: "INR",
    durationMonths: 3,
    minCgpa: null,
    maxActiveBacklogs: 1,
    eligibleBranches: ["CSE", "IT", "ECE", "ALL"],
    eligibleDegrees: ["B.Tech", "B.E.", "BCA", "B.Sc", "MCA"],
    eligibleGradYears: [2026, 2027, 2028],
    description:
      "Collaborate with product designers to craft accessible telemetry tables, keyboard-first workflows, and crisp React interfaces.",
    eligibilityNotes:
      "Portfolio or GitHub projects in React and TypeScript valued more than CGPA cutoffs. Open across all Indian colleges.",
    applyUrl: "https://example.invalid/apply/vervestack-fe-intern",
    deadlineAt: new Date(Date.now() + 25 * 24 * 60 * 60 * 1000).toISOString(),
    postedAt: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString(),
    company: {
      id: "comp-3",
      name: "VerveStack Cloud",
      slug: "vervestack-cloud",
      websiteUrl: null,
      logoUrl: null,
      industry: "Developer SaaS",
      headquarters: "Hyderabad, Telangana",
      isVerified: true
    },
    skills: [
      { id: "s9", name: "React", normalizedName: "react", isRequired: true },
      { id: "s10", name: "TypeScript", normalizedName: "typescript", isRequired: true },
      { id: "s11", name: "Tailwind CSS", normalizedName: "tailwind-css", isRequired: false }
    ]
  },
  {
    id: "preview-4",
    title: "Graduate Data & Python Engineer",
    slug: "graduate-data-analyst-neev-pune-2026",
    opportunityType: "FRESHER_JOB",
    workMode: "HYBRID",
    status: "ACTIVE",
    location: "Pune, Maharashtra",
    isIndiaRemote: false,
    stipendMin: null,
    stipendMax: null,
    ctcMinLpa: 7.5,
    ctcMaxLpa: 9.5,
    currency: "INR",
    durationMonths: null,
    minCgpa: 7.0,
    maxActiveBacklogs: 0,
    eligibleBranches: ["CSE", "IT", "ECE", "AIML", "DS"],
    eligibleDegrees: ["B.Tech", "B.E.", "B.Sc", "M.Sc", "MCA"],
    eligibleGradYears: [2025, 2026],
    description:
      "Build Python data normalization pipelines, SQL quality checks, and analytical reporting APIs for enterprise datasets.",
    eligibilityNotes:
      "Strong SQL and Python scripting skills required; prior internship or open-source data tooling experience is a plus.",
    applyUrl: "https://example.invalid/apply/neev-data-eng",
    deadlineAt: new Date(Date.now() + 9 * 24 * 60 * 60 * 1000).toISOString(),
    postedAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
    company: {
      id: "comp-4",
      name: "Neev Analytics",
      slug: "neev-analytics",
      websiteUrl: null,
      logoUrl: null,
      industry: "Enterprise Data",
      headquarters: "Pune, Maharashtra",
      isVerified: false
    },
    skills: [
      { id: "s12", name: "Python", normalizedName: "python", isRequired: true },
      { id: "s13", name: "SQL", normalizedName: "sql", isRequired: true },
      { id: "s14", name: "PostgreSQL", normalizedName: "postgresql", isRequired: false }
    ]
  }
];

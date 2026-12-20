import path from "node:path";
import dotenv from "dotenv";
import { PrismaClient } from "@prisma/client";

dotenv.config({ path: path.resolve(process.cwd(), ".env") });
dotenv.config({ path: path.resolve(process.cwd(), "..", ".env") });

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding Likely Phase 1 development data...");

  const source = await prisma.jobSource.upsert({
    where: { slug: "likely-curated-preview" },
    update: {
      name: "Likely Curated Preview",
      sourceType: "MANUAL",
      baseUrl: "manual://likely-curated-preview",
      isActive: true
    },
    create: {
      name: "Likely Curated Preview",
      slug: "likely-curated-preview",
      sourceType: "MANUAL",
      baseUrl: "manual://likely-curated-preview",
      isActive: true
    }
  });

  const companies = [
    {
      name: "Razorflow Payments",
      slug: "razorflow-payments",
      websiteUrl: null,
      industry: "Fintech Infrastructure",
      headquarters: "Bengaluru, Karnataka",
      description: "Developer-first payment and treasury infrastructure for Indian businesses.",
      isVerified: true
    },
    {
      name: "Kitegrid Logistics",
      slug: "kitegrid-logistics",
      websiteUrl: null,
      industry: "Supply Chain & Commerce",
      headquarters: "Gurugram, Haryana",
      description: "Hyperlocal dispatch and warehouse automation across Indian metros.",
      isVerified: true
    },
    {
      name: "VerveStack Cloud",
      slug: "vervestack-cloud",
      websiteUrl: null,
      industry: "Developer SaaS",
      headquarters: "Hyderabad, Telangana",
      description: "Observability and reliability tooling built for modern product teams.",
      isVerified: true
    },
    {
      name: "Neev Analytics",
      slug: "neev-analytics",
      websiteUrl: null,
      industry: "Enterprise Data",
      headquarters: "Pune, Maharashtra",
      description: "Decision intelligence and telemetry products for financial workflows.",
      isVerified: false
    }
  ];

  const companyMap = new Map<string, string>();
  for (const company of companies) {
    const saved = await prisma.company.upsert({
      where: { slug: company.slug },
      update: company,
      create: company
    });
    companyMap.set(company.slug, saved.id);
  }

  const now = new Date();
  const daysFromNow = (days: number) =>
    new Date(now.getTime() + days * 24 * 60 * 60 * 1000);

  const sampleJobs = [
    {
      slug: "software-engineering-intern-razorflow-2027",
      externalId: "preview-1",
      title: "Software Engineering Intern (Backend & APIs)",
      companySlug: "razorflow-payments",
      opportunityType: "INTERNSHIP" as const,
      workMode: "HYBRID" as const,
      location: "Bengaluru, Karnataka",
      isIndiaRemote: false,
      stipendMin: 40000,
      stipendMax: 55000,
      ctcMinLpa: null,
      ctcMaxLpa: null,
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
      applyUrl: "",
      applicationUrl: null,
      sourceUrl: null,
      sourcePlatform: null,
      canonicalUrl: "",
      deadlineAt: daysFromNow(18),
      postedAt: daysFromNow(-2),
      skills: ["TypeScript", "Node.js", "PostgreSQL", "REST APIs"]
    },
    {
      slug: "fresher-backend-engineer-kitegrid-2026",
      externalId: "preview-2",
      title: "Software Development Engineer I — Fresher",
      companySlug: "kitegrid-logistics",
      opportunityType: "FRESHER_JOB" as const,
      workMode: "ONSITE" as const,
      location: "Gurugram, Haryana",
      isIndiaRemote: false,
      stipendMin: null,
      stipendMax: null,
      ctcMinLpa: 10.5,
      ctcMaxLpa: 14.0,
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
      applyUrl: "",
      applicationUrl: null,
      sourceUrl: null,
      sourcePlatform: null,
      canonicalUrl: "",
      deadlineAt: daysFromNow(12),
      postedAt: daysFromNow(-4),
      skills: ["Node.js", "Redis", "PostgreSQL", "Docker"]
    },
    {
      slug: "frontend-product-intern-vervestack-remote",
      externalId: "preview-3",
      title: "Frontend Engineering Intern (React + TypeScript)",
      companySlug: "vervestack-cloud",
      opportunityType: "INTERNSHIP" as const,
      workMode: "REMOTE" as const,
      location: "Remote (India)",
      isIndiaRemote: true,
      stipendMin: 30000,
      stipendMax: 35000,
      ctcMinLpa: null,
      ctcMaxLpa: null,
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
      applyUrl: "",
      applicationUrl: null,
      sourceUrl: null,
      sourcePlatform: null,
      canonicalUrl: "",
      deadlineAt: daysFromNow(25),
      postedAt: daysFromNow(-1),
      skills: ["React", "TypeScript", "Tailwind CSS", "Accessibility"]
    },
    {
      slug: "graduate-data-analyst-neev-pune-2026",
      externalId: "preview-4",
      title: "Graduate Data & Python Engineer",
      companySlug: "neev-analytics",
      opportunityType: "FRESHER_JOB" as const,
      workMode: "HYBRID" as const,
      location: "Pune, Maharashtra",
      isIndiaRemote: false,
      stipendMin: null,
      stipendMax: null,
      ctcMinLpa: 7.5,
      ctcMaxLpa: 9.5,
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
      applyUrl: "",
      applicationUrl: null,
      sourceUrl: null,
      sourcePlatform: null,
      canonicalUrl: "",
      deadlineAt: daysFromNow(9),
      postedAt: daysFromNow(-3),
      skills: ["Python", "SQL", "PostgreSQL", "Pandas"]
    }
  ];

  for (const item of sampleJobs) {
    const companyId = companyMap.get(item.companySlug);
    if (!companyId) continue;

    const job = await prisma.job.upsert({
      where: { slug: item.slug },
      update: {
        title: item.title,
        companyId,
        sourceId: source.id,
        externalId: item.externalId,
        canonicalUrl: item.canonicalUrl,
        applyUrl: item.applyUrl,
        applicationUrl: item.applicationUrl,
        sourceUrl: item.sourceUrl,
        sourcePlatform: item.sourcePlatform,
        opportunityType: item.opportunityType,
        workMode: item.workMode,
        status: "ACTIVE",
        location: item.location,
        isIndiaRemote: item.isIndiaRemote,
        stipendMin: item.stipendMin,
        stipendMax: item.stipendMax,
        ctcMinLpa: item.ctcMinLpa,
        ctcMaxLpa: item.ctcMaxLpa,
        durationMonths: item.durationMonths,
        minCgpa: item.minCgpa,
        maxActiveBacklogs: item.maxActiveBacklogs,
        eligibleBranches: item.eligibleBranches,
        eligibleDegrees: item.eligibleDegrees,
        eligibleGradYears: item.eligibleGradYears,
        description: item.description,
        eligibilityNotes: item.eligibilityNotes,
        deadlineAt: item.deadlineAt,
        postedAt: item.postedAt
      },
      create: {
        title: item.title,
        slug: item.slug,
        companyId,
        sourceId: source.id,
        externalId: item.externalId,
        canonicalUrl: item.canonicalUrl,
        applyUrl: item.applyUrl,
        applicationUrl: item.applicationUrl,
        sourceUrl: item.sourceUrl,
        sourcePlatform: item.sourcePlatform,
        opportunityType: item.opportunityType,
        workMode: item.workMode,
        status: "ACTIVE",
        location: item.location,
        isIndiaRemote: item.isIndiaRemote,
        stipendMin: item.stipendMin,
        stipendMax: item.stipendMax,
        ctcMinLpa: item.ctcMinLpa,
        ctcMaxLpa: item.ctcMaxLpa,
        durationMonths: item.durationMonths,
        minCgpa: item.minCgpa,
        maxActiveBacklogs: item.maxActiveBacklogs,
        eligibleBranches: item.eligibleBranches,
        eligibleDegrees: item.eligibleDegrees,
        eligibleGradYears: item.eligibleGradYears,
        description: item.description,
        eligibilityNotes: item.eligibilityNotes,
        deadlineAt: item.deadlineAt,
        postedAt: item.postedAt
      }
    });

    for (const skillName of item.skills) {
      const normalizedName = skillName.toLowerCase().replace(/\s+/g, "-");
      await prisma.jobSkill.upsert({
        where: {
          jobId_normalizedName: {
            jobId: job.id,
            normalizedName
          }
        },
        update: { name: skillName, isRequired: true },
        create: {
          jobId: job.id,
          name: skillName,
          normalizedName,
          isRequired: true
        }
      });
    }
  }

  console.log("Seeded 4 companies and 4 preview opportunities successfully.");
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

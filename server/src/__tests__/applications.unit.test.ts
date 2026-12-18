import { describe, expect, it, vi } from "vitest";
import { generateDraftForQuestion } from "../modules/applications/answerDraftGenerator";
import { buildSafeAutofillBundle } from "../modules/applications/autofillBuilder";
import { extractApplicationQuestionsFromPortal } from "../modules/applications/questionExtractor";
import { rankResumesForJob } from "../modules/applications/resumeSelector";
import { evaluateStudentJobMatch } from "../modules/matching/matching.engine";

const sampleJob = {
  id: "job-1",
  title: "Backend Node.js Intern",
  opportunityType: "INTERNSHIP" as const,
  workMode: "HYBRID" as const,
  status: "ACTIVE" as const,
  location: "Bengaluru, Karnataka",
  isIndiaRemote: false,
  minCgpa: 7.5,
  maxActiveBacklogs: 0,
  eligibleBranches: ["CSE", "IT"],
  eligibleDegrees: ["B.Tech"],
  eligibleGradYears: [2027],
  description: "Build scalable REST APIs in TypeScript, Node.js, and PostgreSQL.",
  eligibilityNotes: "2027 batch only.",
  deadlineAt: null,
  companyName: "Razorflow India",
  skills: [
    { name: "TypeScript", normalizedName: "typescript", isRequired: true },
    { name: "Node.js", normalizedName: "nodejs", isRequired: true },
    { name: "PostgreSQL", normalizedName: "postgresql", isRequired: true }
  ]
};

const baseStudentWithoutResume = {
  userId: "u-1",
  profile: {
    collegeName: "NIT Surathkal",
    degree: "B.Tech",
    branch: "CSE",
    graduationYear: 2027,
    cgpa: 8.6,
    activeBacklogs: 0,
    city: "Bengaluru",
    state: "Karnataka",
    skills: ["TypeScript"]
  },
  preference: {
    preferredRoles: ["Backend Engineer"],
    preferredTypes: ["INTERNSHIP" as const],
    preferredWorkModes: ["HYBRID" as const],
    preferredLocations: ["Bengaluru"]
  }
};

describe("Phase 8 Assisted Applications — Unit Tests", () => {
  it("selects the highest-scoring matching resume version for a role", () => {
    const mlResume = {
      id: "res-ml",
      title: "ML Research Resume",
      fileName: "ml_cv.pdf",
      parseStatus: "COMPLETED" as const,
      parsedSkills: ["PyTorch", "Pandas"],
      extractedText: "PyTorch CNN experiments.",
      isReviewed: true,
      isPrimary: true,
      updatedAt: new Date("2026-12-10T00:00:00Z"),
      parsedData: {
        name: "Diya Menon",
        education: [],
        graduationYear: 2027,
        skills: ["PyTorch", "Pandas"],
        experience: [],
        projects: [{ title: "Image Classifier", technologies: ["PyTorch"], description: "CNN" }],
        technologies: ["PyTorch"],
        warnings: []
      },
      reviewedData: null
    };

    const backendResume = {
      id: "res-backend",
      title: "Backend Node Resume",
      fileName: "backend_cv.pdf",
      parseStatus: "COMPLETED" as const,
      parsedSkills: ["TypeScript", "Node.js", "PostgreSQL"],
      extractedText: "Built REST APIs with Node.js, TypeScript, and PostgreSQL.",
      isReviewed: true,
      isPrimary: false,
      updatedAt: new Date("2026-12-09T00:00:00Z"),
      parsedData: {
        name: "Diya Menon",
        education: [],
        graduationYear: 2027,
        skills: ["TypeScript", "Node.js", "PostgreSQL"],
        experience: [
          {
            role: "Backend Intern",
            organization: "FinCore",
            duration: "May 2025 - Jul 2025",
            highlights: ["Built REST services"]
          }
        ],
        projects: [
          {
            title: "Payment Reconciliation API",
            technologies: ["Node.js", "TypeScript", "PostgreSQL"],
            description: "High-throughput API pipeline"
          }
        ],
        technologies: ["Express", "PostgreSQL"],
        warnings: []
      },
      reviewedData: null
    };

    const ranked = rankResumesForJob(
      baseStudentWithoutResume,
      [mlResume, backendResume],
      sampleJob
    );

    expect(ranked.recommendedResumeId).toBe("res-backend");
    expect(ranked.candidates).toHaveLength(2);
    expect(ranked.candidates[0]?.resumeId).toBe("res-backend");
    expect(ranked.candidates[0]!.matchScore).toBeGreaterThan(
      ranked.candidates[1]!.matchScore
    );
  });

  it("extracts Greenhouse questions cleanly and never bypasses CAPTCHA or login walls", async () => {
    const ghFetcher = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          questions: [
            {
              label: "Why do you want to join Razorflow?",
              required: true,
              fields: [{ name: "question_101", type: "textarea", values: [] }]
            },
            {
              label: "GitHub URL",
              required: false,
              fields: [{ name: "question_102", type: "input_text", values: [] }]
            }
          ]
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const ghResult = await extractApplicationQuestionsFromPortal(
      {
        title: sampleJob.title,
        companyName: sampleJob.companyName,
        location: sampleJob.location,
        workMode: sampleJob.workMode,
        applyUrl: "https://boards.greenhouse.io/razorflow/jobs/12345",
        skills: ["TypeScript", "Node.js"],
        eligibleGradYears: [2027]
      },
      { allowExternalFetch: true, fetcher: ghFetcher }
    );

    expect(ghResult.portalSupportLevel).toBe("GREENHOUSE_API_SCHEMA");
    expect(ghResult.captchaOrLoginDetected).toBe(false);
    expect(ghResult.questions).toHaveLength(2);
    expect(ghResult.questions[0]?.prompt).toBe("Why do you want to join Razorflow?");

    // CAPTCHA gate detected -> abort cleanly without bypassing
    const captchaFetcher = vi.fn().mockResolvedValue(
      new Response(
        "<html><body><form><div class='g-recaptcha'></div></form></body></html>",
        { status: 200, headers: { "Content-Type": "text/html" } }
      )
    );

    const blockedResult = await extractApplicationQuestionsFromPortal(
      {
        title: sampleJob.title,
        companyName: sampleJob.companyName,
        location: sampleJob.location,
        workMode: sampleJob.workMode,
        applyUrl: "https://careers.example.com/apply/123",
        skills: ["TypeScript"],
        eligibleGradYears: [2027]
      },
      { allowExternalFetch: true, fetcher: captchaFetcher }
    );

    expect(blockedResult.captchaOrLoginDetected).toBe(true);
    expect(blockedResult.portalSupportLevel).toBe("MANUAL_ASSISTED");
    expect(blockedResult.portalCompatibilityNote).toMatch(/CAPTCHA/i);
  });

  it("generates concise, fact-grounded unapproved drafts and safe Lever/manual autofill bundles", () => {
    const resume = {
      id: "res-1",
      title: "Backend Resume",
      parseStatus: "COMPLETED" as const,
      parsedSkills: ["TypeScript", "Node.js", "PostgreSQL"],
      extractedText: "Node.js TypeScript PostgreSQL",
      isReviewed: true,
      parsedData: {
        name: "Diya Menon",
        education: [
          {
            institution: "NIT Surathkal",
            degree: "B.Tech",
            branch: "CSE",
            graduationYear: 2027,
            cgpa: 8.6
          }
        ],
        graduationYear: 2027,
        skills: ["TypeScript", "Node.js", "PostgreSQL"],
        experience: [],
        projects: [
          {
            title: "Payment Reconciliation API",
            technologies: ["Node.js", "PostgreSQL"],
            description: "Built REST endpoints."
          }
        ],
        technologies: [],
        warnings: []
      },
      reviewedData: null
    };

    const match = evaluateStudentJobMatch(
      { ...baseStudentWithoutResume, primaryResume: resume },
      sampleJob
    );

    const draftWhy = generateDraftForQuestion(
      {
        id: "q1",
        prompt: "Why do you want to join Razorflow India as Backend Node.js Intern?",
        fieldName: "why_company",
        type: "TEXTAREA",
        required: true,
        options: [],
        source: "GREENHOUSE"
      },
      {
        fullName: "Diya Menon",
        email: "diya@college.edu.in",
        phone: null,
        linkedinUrl: "https://linkedin.com/in/diya",
        githubUrl: "https://github.com/diya",
        portfolioUrl: null,
        student: { ...baseStudentWithoutResume, primaryResume: resume },
        selectedResume: resume,
        job: sampleJob,
        match
      }
    );

    expect(draftWhy.approved).toBe(false);
    expect(draftWhy.answer).toContain("B.Tech");
    expect(draftWhy.answer).toContain("NIT Surathkal");
    expect(draftWhy.answer).toContain("Payment Reconciliation API");
    expect(draftWhy.usedFacts.length).toBeGreaterThanOrEqual(2);

    // Phone not present -> stays empty + flagged in missingFacts instead of inventing a fake number
    const draftPhone = generateDraftForQuestion(
      {
        id: "q2",
        prompt: "Phone Number",
        fieldName: "phone",
        type: "TEXT",
        required: false,
        options: [],
        source: "LEVER"
      },
      {
        fullName: "Diya Menon",
        email: "diya@college.edu.in",
        phone: null,
        linkedinUrl: null,
        githubUrl: null,
        portfolioUrl: null,
        student: { ...baseStudentWithoutResume, primaryResume: resume },
        selectedResume: resume,
        job: sampleJob,
        match
      }
    );
    expect(draftPhone.answer).toBe("");
    expect(draftPhone.missingFacts).toContain("Phone number");

    // Autofill bundle sets prefillUrl ONLY for non-blocked Lever postings and always keeps safety guarantee
    const leverAutofill = buildSafeAutofillBundle({
      portalSupportLevel: "LEVER_SCHEMA",
      portalUrl: "https://jobs.lever.co/razorflow/abc-123",
      captchaOrLoginDetected: false,
      questions: [draftWhy],
      studentName: "Diya Menon",
      studentEmail: "diya@college.edu.in",
      phone: null,
      linkedinUrl: "https://linkedin.com/in/diya",
      githubUrl: null,
      portfolioUrl: null
    });

    expect(leverAutofill.supported).toBe(true);
    expect(leverAutofill.prefillUrl).toContain(
      "https://jobs.lever.co/razorflow/abc-123/apply?"
    );
    expect(leverAutofill.prefillUrl).toContain("name=Diya+Menon");
    expect(leverAutofill.safetyGuarantee).toMatch(
      /never submits applications automatically/i
    );
  });
});

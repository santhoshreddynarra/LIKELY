import { describe, expect, it } from "vitest";
import {
  computeJobMatchHash,
  computeStudentMatchHash,
  evaluateStudentJobMatch,
  type MatchJobInput,
  type MatchStudentInput
} from "../modules/matching/matching.engine";
import { computeSemanticTextSimilarity } from "../modules/matching/semanticSimilarity";

const referenceNow = new Date("2026-12-18T12:00:00.000Z");

function makeBaseStudent(
  overrides: Partial<MatchStudentInput> = {}
): MatchStudentInput {
  return {
    userId: "student-1",
    profile: {
      collegeName: "NIT Surathkal",
      degree: "B.Tech",
      branch: "CSE",
      graduationYear: 2027,
      cgpa: 8.4,
      activeBacklogs: 0,
      city: "Bengaluru",
      state: "Karnataka",
      skills: ["TypeScript", "PostgreSQL", "Docker"]
    },
    preference: {
      preferredRoles: ["Backend Engineer", "Software Engineer"],
      preferredTypes: ["INTERNSHIP"],
      preferredWorkModes: ["HYBRID", "REMOTE"],
      preferredLocations: ["Bengaluru"]
    },
    primaryResume: {
      id: "res-1",
      title: "Backend Resume v1",
      parseStatus: "COMPLETED",
      parsedSkills: ["TypeScript", "Node.js", "PostgreSQL"],
      extractedText:
        "Built REST APIs using Express, TypeScript, and PostgreSQL during 6 month backend internship.",
      isReviewed: true,
      parsedData: {
        name: "Aarav Sharma",
        education: [
          {
            institution: "NIT Surathkal",
            degree: "B.Tech",
            branch: "CSE",
            graduationYear: 2027,
            cgpa: 8.4
          }
        ],
        graduationYear: 2027,
        skills: ["TypeScript", "Node.js", "PostgreSQL"],
        experience: [
          {
            role: "Backend Engineering Intern",
            organization: "FinCore Labs",
            duration: "May 2025 - Oct 2025",
            highlights: ["Built REST API endpoints and SQL optimizations"]
          }
        ],
        projects: [
          {
            title: "Scalable Job Ingestion Service",
            technologies: ["TypeScript", "PostgreSQL", "Redis"],
            description: "Designed RESTful backend microservices"
          }
        ],
        technologies: ["Redis", "Express"],
        warnings: []
      },
      reviewedData: null
    },
    ...overrides
  };
}

function makeBaseJob(overrides: Partial<MatchJobInput> = {}): MatchJobInput {
  return {
    id: "job-1",
    title: "Backend Engineering Intern",
    opportunityType: "INTERNSHIP",
    workMode: "HYBRID",
    status: "ACTIVE",
    location: "Bangalore, Karnataka",
    isIndiaRemote: false,
    minCgpa: 7.5,
    maxActiveBacklogs: 0,
    eligibleBranches: ["CSE", "IT"],
    eligibleDegrees: ["B.Tech", "M.Tech"],
    eligibleGradYears: [2027],
    description:
      "Build HTTP REST APIs with TypeScript, Node.js, and PostgreSQL. 0-1 years experience welcome.",
    eligibilityNotes: "Open to 2027 batch with zero active backlogs.",
    deadlineAt: new Date("2027-02-01T00:00:00.000Z"),
    skills: [
      { name: "TypeScript", normalizedName: "typescript", isRequired: true },
      { name: "Node.js", normalizedName: "nodejs", isRequired: true },
      { name: "PostgreSQL", normalizedName: "postgresql", isRequired: true },
      { name: "Redis", normalizedName: "redis", isRequired: false }
    ],
    ...overrides
  };
}

describe("Phase 6 Matching Engine — Hard Eligibility & Transparent Scoring", () => {
  it("evaluates an eligible student with exact 40/30/20/10 weights and alias matching", () => {
    const student = makeBaseStudent({
      profile: {
        ...makeBaseStudent().profile!,
        degree: "Bachelor of Technology",
        branch: "Computer Science",
        skills: ["TS", "Postgres", "NodeJS"]
      },
      preference: {
        preferredRoles: ["Backend Engineer"],
        preferredTypes: ["INTERNSHIP"],
        preferredWorkModes: ["HYBRID"],
        preferredLocations: ["Bangalore"]
      }
    });

    const result = evaluateStudentJobMatch(student, makeBaseJob(), referenceNow);

    expect(result.eligibilityStatus).toBe("ELIGIBLE");
    expect(result.skillScore).toBeGreaterThanOrEqual(35);
    expect(result.educationScore).toBe(30);
    expect(result.locationScore).toBe(10);
    expect(result.overallScore).toBe(
      result.skillScore +
        result.educationScore +
        result.roleScore +
        result.locationScore
    );
    expect(result.overallScore).toBeGreaterThanOrEqual(85);
    expect(result.matchedSkills).toEqual(
      expect.arrayContaining(["TypeScript", "Node.js", "PostgreSQL", "Redis"])
    );
    expect(result.missingRequiredSkills).toEqual([]);
    expect(result.preferredSkills).toEqual(["Redis"]);
    expect(result.explanation.components.map((c) => c.weightPercent)).toEqual([
      40, 30, 20, 10
    ]);
  });

  it("never marks student eligible when any explicit hard requirement fails (even with 100% skills)", () => {
    const base = makeBaseStudent();

    // 1. Wrong graduation year
    const wrongYear = evaluateStudentJobMatch(
      base,
      makeBaseJob({ eligibleGradYears: [2025] }),
      referenceNow
    );
    expect(wrongYear.eligibilityStatus).toBe("INELIGIBLE");
    expect(
      wrongYear.explanation.hardChecks.find(
        (c) => c.criterion === "GRADUATION_YEAR"
      )?.status
    ).toBe("FAILED");
    expect(wrongYear.matchedSkills.length).toBeGreaterThanOrEqual(3);

    // 2. Degree mismatch (BCA student vs B.Tech / M.Tech)
    const wrongDegree = evaluateStudentJobMatch(
      makeBaseStudent({
        profile: { ...base.profile!, degree: "BCA" }
      }),
      makeBaseJob({ eligibleDegrees: ["B.Tech", "M.Tech"] }),
      referenceNow
    );
    expect(wrongDegree.eligibilityStatus).toBe("INELIGIBLE");

    // 3. Branch mismatch (ME student vs CSE / IT)
    const wrongBranch = evaluateStudentJobMatch(
      makeBaseStudent({
        profile: { ...base.profile!, branch: "ME" }
      }),
      makeBaseJob({ eligibleBranches: ["CSE", "IT"] }),
      referenceNow
    );
    expect(wrongBranch.eligibilityStatus).toBe("INELIGIBLE");

    // 4. Below CGPA cutoff
    const lowCgpa = evaluateStudentJobMatch(
      makeBaseStudent({
        profile: { ...base.profile!, cgpa: 7.2 }
      }),
      makeBaseJob({ minCgpa: 7.5 }),
      referenceNow
    );
    expect(lowCgpa.eligibilityStatus).toBe("INELIGIBLE");

    // 5. Active backlogs exceed limit
    const activeBacklog = evaluateStudentJobMatch(
      makeBaseStudent({
        profile: { ...base.profile!, activeBacklogs: 1 }
      }),
      makeBaseJob({ maxActiveBacklogs: 0 }),
      referenceNow
    );
    expect(activeBacklog.eligibilityStatus).toBe("INELIGIBLE");

    // 6. Prior full-time experience requirement violated (3+ years vs 6 months resume)
    const insufficientExp = evaluateStudentJobMatch(
      base,
      makeBaseJob({
        description:
          "Looking for backend engineers with 3+ years of software experience in TypeScript."
      }),
      referenceNow
    );
    expect(insufficientExp.eligibilityStatus).toBe("INELIGIBLE");
    expect(
      insufficientExp.explanation.hardChecks.find(
        (c) => c.criterion === "EXPERIENCE"
      )?.status
    ).toBe("FAILED");

    // 7. Expired deadline
    const expired = evaluateStudentJobMatch(
      base,
      makeBaseJob({ deadlineAt: new Date("2026-12-01T00:00:00.000Z") }),
      referenceNow
    );
    expect(expired.eligibilityStatus).toBe("INELIGIBLE");

    // 8. Premier institute restriction violated by unlisted private college
    const nonPremier = evaluateStudentJobMatch(
      makeBaseStudent({
        profile: { ...base.profile!, collegeName: "ABC Engineering College Pune" }
      }),
      makeBaseJob({
        eligibilityNotes: "Open to IIT/NIT/IIIT students only."
      }),
      referenceNow
    );
    expect(nonPremier.eligibilityStatus).toBe("INELIGIBLE");
  });

  it("returns POSSIBLY_ELIGIBLE when known criteria pass and another stated requirement lacks student data", () => {
    const partialStudent = makeBaseStudent({
      profile: {
        ...makeBaseStudent().profile!,
        cgpa: null
      },
      primaryResume: null
    });

    const result = evaluateStudentJobMatch(
      partialStudent,
      makeBaseJob(),
      referenceNow
    );

    expect(result.eligibilityStatus).toBe("POSSIBLY_ELIGIBLE");
    expect(
      result.explanation.hardChecks.find((c) => c.criterion === "MIN_CGPA")?.status
    ).toBe("UNKNOWN");
  });

  it("keeps unknown data UNKNOWN when job specifies no criteria or student has blank academics", () => {
    const emptyStudent = makeBaseStudent({
      profile: {
        collegeName: null,
        degree: null,
        branch: null,
        graduationYear: null,
        cgpa: null,
        activeBacklogs: 0,
        city: null,
        state: null,
        skills: []
      },
      preference: null,
      primaryResume: null
    });

    const unverifiedByStudent = evaluateStudentJobMatch(
      emptyStudent,
      makeBaseJob(),
      referenceNow
    );
    expect(unverifiedByStudent.eligibilityStatus).toBe("UNKNOWN");

    const unstatedJob = makeBaseJob({
      minCgpa: null,
      maxActiveBacklogs: null,
      eligibleBranches: [],
      eligibleDegrees: [],
      eligibleGradYears: [],
      eligibilityNotes: null,
      description: "Software developer opportunity in India."
    });
    const unverifiedByJob = evaluateStudentJobMatch(
      makeBaseStudent(),
      unstatedJob,
      referenceNow
    );
    expect(unverifiedByJob.eligibilityStatus).toBe("UNKNOWN");
  });

  it("separates missing required skills from closely related semantic skills and preferred skills", () => {
    const student = makeBaseStudent({
      profile: {
        ...makeBaseStudent().profile!,
        skills: ["TypeScript", "MySQL"]
      },
      primaryResume: null
    });

    const job = makeBaseJob({
      skills: [
        { name: "TypeScript", normalizedName: "typescript", isRequired: true },
        { name: "PostgreSQL", normalizedName: "postgresql", isRequired: true },
        { name: "Redis", normalizedName: "redis", isRequired: false }
      ]
    });

    const result = evaluateStudentJobMatch(student, job, referenceNow);

    expect(result.matchedSkills).toEqual(["TypeScript"]);
    expect(result.missingRequiredSkills).toEqual(["PostgreSQL"]);
    expect(result.preferredSkills).toEqual(["Redis"]);
    expect(result.explanation.relatedSkills).toEqual([
      { requiredSkill: "PostgreSQL", matchedVia: "MySQL" }
    ]);
  });

  it("scores paraphrased semantic alignment higher for relevant domains than unrelated roles", () => {
    const backendResume =
      "Backend engineer building HTTP microservices, REST APIs, Node.js servers, and SQL relational databases.";
    const backendJob =
      "Software Intern developing backend server endpoints with Express, TypeScript, and Postgres databases.";
    const embeddedJob =
      "Firmware engineer writing bare-metal RTOS C drivers for automotive CAN bus microcontrollers.";

    const simRelevant = computeSemanticTextSimilarity(backendResume, backendJob);
    const simUnrelated = computeSemanticTextSimilarity(backendResume, embeddedJob);

    expect(simRelevant).toBeGreaterThan(simUnrelated);
    expect(simRelevant).toBeGreaterThan(0.25);
  });

  it("produces deterministic snapshot hashes that change immediately when inputs change", () => {
    const s1 = makeBaseStudent();
    const s2 = makeBaseStudent({
      profile: { ...s1.profile!, cgpa: 8.9 }
    });
    expect(computeStudentMatchHash(s1)).toBe(computeStudentMatchHash(s1));
    expect(computeStudentMatchHash(s1)).not.toBe(computeStudentMatchHash(s2));

    const j1 = makeBaseJob();
    const j2 = makeBaseJob({ minCgpa: 8.0 });
    expect(computeJobMatchHash(j1)).toBe(computeJobMatchHash(j1));
    expect(computeJobMatchHash(j1)).not.toBe(computeJobMatchHash(j2));
  });
});

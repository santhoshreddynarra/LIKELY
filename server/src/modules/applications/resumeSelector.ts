import type {
  ResumeCandidateScore,
  ResumeParseStatus,
  StructuredResumeData
} from "@likely/shared";
import {
  evaluateStudentJobMatch,
  type MatchJobInput,
  type MatchStudentInput
} from "../matching/matching.engine";
import { compareEligibilityPriority } from "../matching/matching.service";

export interface CandidateResumeRecord {
  id: string;
  title: string;
  fileName: string;
  parseStatus: ResumeParseStatus;
  parsedSkills: string[];
  parsedData: StructuredResumeData | null;
  reviewedData: StructuredResumeData | null;
  extractedText: string | null;
  isReviewed: boolean;
  isPrimary: boolean;
  updatedAt: Date;
}

export function rankResumesForJob(
  studentBase: Omit<MatchStudentInput, "primaryResume">,
  resumes: CandidateResumeRecord[],
  job: MatchJobInput,
  now: Date = new Date()
): {
  recommendedResumeId: string | null;
  candidates: ResumeCandidateScore[];
} {
  const usable = resumes.filter((r) => r.parseStatus !== "FAILED");
  if (usable.length === 0) {
    return {
      recommendedResumeId: null,
      candidates: []
    };
  }

  const scored = usable.map((resume) => {
    const match = evaluateStudentJobMatch(
      {
        ...studentBase,
        primaryResume: {
          id: resume.id,
          title: resume.title,
          parseStatus: resume.parseStatus,
          parsedSkills: resume.parsedSkills,
          parsedData: resume.parsedData,
          reviewedData: resume.reviewedData,
          extractedText: resume.extractedText,
          isReviewed: resume.isReviewed,
          updatedAt: resume.updatedAt
        }
      },
      job,
      now
    );

    const reason =
      resume.parseStatus === "SCANNED_PDF" && !resume.isReviewed
        ? "Scanned PDF without manual review; scored using profile fields only."
        : match.matchedSkills.length > 0
          ? `Matched ${match.matchedSkills.length} job skill(s) (${match.matchedSkills.slice(0, 3).join(", ")}) with ${match.overallScore}% overall fit.`
          : `${match.overallScore}% overall alignment with role criteria.`;

    return {
      resume,
      candidate: {
        resumeId: resume.id,
        title: resume.title,
        fileName: resume.fileName,
        isPrimary: resume.isPrimary,
        matchScore: match.overallScore,
        eligibilityStatus: match.eligibilityStatus,
        matchedSkills: match.matchedSkills,
        reason
      } satisfies ResumeCandidateScore
    };
  });

  scored.sort((a, b) => {
    const eligDiff = compareEligibilityPriority(
      a.candidate.eligibilityStatus,
      b.candidate.eligibilityStatus
    );
    if (eligDiff !== 0) return eligDiff;
    if (b.candidate.matchScore !== a.candidate.matchScore) {
      return b.candidate.matchScore - a.candidate.matchScore;
    }
    if (a.resume.isPrimary !== b.resume.isPrimary) {
      return a.resume.isPrimary ? -1 : 1;
    }
    return b.resume.updatedAt.getTime() - a.resume.updatedAt.getTime();
  });

  return {
    recommendedResumeId: scored[0]?.candidate.resumeId ?? null,
    candidates: scored.map((item) => item.candidate)
  };
}

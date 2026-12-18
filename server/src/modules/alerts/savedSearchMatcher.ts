import type {
  OpportunityType,
  SavedSearchFilters,
  WorkMode
} from "@likely/shared";
import {
  canonicalizeBranch,
  canonicalizeSkill,
  doesDegreeSatisfyRequirement,
  extractLocationGroups
} from "../matching/matching.normalization";
import type { ComputedJobMatch } from "../matching/matching.engine";

export interface SavedSearchCandidateJob {
  id: string;
  title: string;
  description: string;
  companyName: string;
  opportunityType: OpportunityType;
  workMode: WorkMode;
  location: string;
  isIndiaRemote: boolean;
  stipendMin: number | null;
  stipendMax: number | null;
  ctcMinLpa: number | null;
  ctcMaxLpa: number | null;
  eligibleBranches: string[];
  eligibleDegrees: string[];
  eligibleGradYears: number[];
  skills: Array<{ name: string; normalizedName: string }>;
}

export function doesJobMatchSavedSearch(
  job: SavedSearchCandidateJob,
  savedSearch: {
    queryFilters: SavedSearchFilters;
    gradYears: number[];
    minMatchScore: number | null;
  },
  match: ComputedJobMatch
): boolean {
  // Never match/alert when hard eligibility explicitly failed
  if (match.eligibilityStatus === "INELIGIBLE") {
    return false;
  }

  if (
    savedSearch.minMatchScore !== null &&
    match.overallScore < savedSearch.minMatchScore
  ) {
    return false;
  }

  const filters = savedSearch.queryFilters;

  if (filters.opportunityType && job.opportunityType !== filters.opportunityType) {
    return false;
  }

  if (filters.workMode && job.workMode !== filters.workMode) {
    return false;
  }

  // Enforce graduation-year-specific saved search criteria
  const targetYears = new Set<number>(savedSearch.gradYears);
  if (filters.gradYear !== undefined) {
    targetYears.add(filters.gradYear);
  }
  if (targetYears.size > 0) {
    const hasYearOverlap = job.eligibleGradYears.some((y) =>
      targetYears.has(y)
    );
    if (!hasYearOverlap) {
      return false;
    }
  }

  if (filters.degree) {
    if (
      job.eligibleDegrees.length === 0 ||
      !doesDegreeSatisfyRequirement(filters.degree, job.eligibleDegrees)
    ) {
      return false;
    }
  }

  if (filters.branch) {
    const wantedBranch = canonicalizeBranch(filters.branch);
    const jobBranches = job.eligibleBranches
      .map(canonicalizeBranch)
      .filter((v): v is string => Boolean(v));
    if (
      !wantedBranch ||
      jobBranches.length === 0 ||
      (!jobBranches.includes("ALL") && !jobBranches.includes(wantedBranch))
    ) {
      return false;
    }
  }

  if (filters.location) {
    const filterGroups = extractLocationGroups(filters.location);
    const jobGroups = extractLocationGroups(job.location);
    const rawSubstring = job.location
      .toLowerCase()
      .includes(filters.location.trim().toLowerCase());
    const groupOverlap = Array.from(filterGroups).some((g) => jobGroups.has(g));
    const remoteMatch =
      filterGroups.has("remote") && (job.workMode === "REMOTE" || job.isIndiaRemote);

    if (!rawSubstring && !groupOverlap && !remoteMatch) {
      return false;
    }
  }

  if (filters.skills) {
    const wantedSkills = filters.skills
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .map(canonicalizeSkill);
    const jobSkillSet = new Set(
      job.skills.map((s) => canonicalizeSkill(s.name || s.normalizedName))
    );
    for (const wanted of wantedSkills) {
      if (!jobSkillSet.has(wanted)) {
        return false;
      }
    }
  }

  if (filters.minStipendInr !== undefined) {
    const maxStipend = job.stipendMax ?? job.stipendMin ?? 0;
    if (maxStipend < filters.minStipendInr) {
      return false;
    }
  }

  if (filters.minCtcLpa !== undefined) {
    const maxCtc = job.ctcMaxLpa ?? job.ctcMinLpa ?? 0;
    if (maxCtc < filters.minCtcLpa) {
      return false;
    }
  }

  if (filters.hasCompensation) {
    const hasComp = Boolean(
      job.stipendMin !== null ||
        job.stipendMax !== null ||
        job.ctcMinLpa !== null ||
        job.ctcMaxLpa !== null
    );
    if (!hasComp) {
      return false;
    }
  }

  if (filters.search?.trim()) {
    const term = filters.search.trim().toLowerCase();
    const haystack = [
      job.title,
      job.companyName,
      job.description,
      ...job.skills.map((s) => s.name)
    ]
      .join(" ")
      .toLowerCase();

    if (!haystack.includes(term)) {
      return false;
    }
  }

  return true;
}

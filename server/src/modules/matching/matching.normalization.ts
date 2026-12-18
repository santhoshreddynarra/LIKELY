import type { ResumeExperienceEntry } from "@likely/shared";

const SKILL_ALIASES: Record<string, string> = {
  js: "javascript",
  javascript: "javascript",
  es6: "javascript",
  ecmascript: "javascript",
  ts: "typescript",
  typescript: "typescript",
  py: "python",
  python: "python",
  python3: "python",
  react: "react",
  reactjs: "react",
  "react.js": "react",
  next: "nextjs",
  nextjs: "nextjs",
  "next.js": "nextjs",
  node: "nodejs",
  nodejs: "nodejs",
  "node.js": "nodejs",
  express: "express",
  expressjs: "express",
  "express.js": "express",
  postgres: "postgresql",
  postgresql: "postgresql",
  psql: "postgresql",
  mysql: "mysql",
  sql: "sql",
  sqlite: "sqlite",
  mongo: "mongodb",
  mongodb: "mongodb",
  redis: "redis",
  kafka: "kafka",
  prisma: "prisma",
  spring: "spring-boot",
  "spring-boot": "spring-boot",
  springboot: "spring-boot",
  "spring boot": "spring-boot",
  java: "java",
  "c++": "cpp",
  cpp: "cpp",
  "c#": "csharp",
  csharp: "csharp",
  go: "go",
  golang: "go",
  fastapi: "fastapi",
  django: "django",
  flask: "flask",
  tailwind: "tailwind-css",
  tailwindcss: "tailwind-css",
  "tailwind-css": "tailwind-css",
  "tailwind css": "tailwind-css",
  html: "html",
  html5: "html",
  css: "css",
  css3: "css",
  rest: "rest-apis",
  "rest-api": "rest-apis",
  "rest-apis": "rest-apis",
  "rest api": "rest-apis",
  "rest apis": "rest-apis",
  restful: "rest-apis",
  "restful api": "rest-apis",
  "restful apis": "rest-apis",
  graphql: "graphql",
  docker: "docker",
  k8s: "kubernetes",
  kubernetes: "kubernetes",
  aws: "aws",
  "amazon web services": "aws",
  gcp: "gcp",
  "google cloud": "gcp",
  "google cloud platform": "gcp",
  azure: "azure",
  "microsoft azure": "azure",
  git: "git",
  github: "git",
  linux: "linux",
  ml: "machine-learning",
  "machine learning": "machine-learning",
  "machine-learning": "machine-learning",
  dl: "deep-learning",
  "deep learning": "deep-learning",
  "deep-learning": "deep-learning",
  pytorch: "pytorch",
  tensorflow: "tensorflow",
  tf: "tensorflow",
  pandas: "pandas",
  numpy: "numpy",
  dsa: "dsa",
  "data structures": "dsa",
  "data structures and algorithms": "dsa",
  "data structures & algorithms": "dsa"
};

const SKILL_CLUSTERS: Array<{ label: string; members: string[] }> = [
  {
    label: "SQL & relational databases",
    members: ["postgresql", "mysql", "sqlite", "sql", "prisma"]
  },
  {
    label: "Node.js backend stack",
    members: ["nodejs", "express", "nestjs", "fastify", "typescript"]
  },
  {
    label: "Python web APIs",
    members: ["python", "fastapi", "django", "flask"]
  },
  {
    label: "Modern React frontend",
    members: ["react", "nextjs", "typescript", "javascript", "tailwind-css"]
  },
  {
    label: "Java backend stack",
    members: ["java", "spring-boot", "kafka"]
  },
  {
    label: "Cloud & containers",
    members: ["docker", "kubernetes", "aws", "gcp", "azure", "linux"]
  },
  {
    label: "ML & data science",
    members: ["machine-learning", "deep-learning", "pytorch", "tensorflow", "pandas", "numpy", "python"]
  }
];

export function canonicalizeSkill(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (SKILL_ALIASES[cleaned]) {
    return SKILL_ALIASES[cleaned];
  }

  const hyphenated = cleaned.replace(/\s+/g, "-");
  return SKILL_ALIASES[hyphenated] ?? hyphenated;
}

export function findRelatedSkillMatch(
  requiredCanonical: string,
  studentSkillMap: Map<string, string>
): string | null {
  for (const cluster of SKILL_CLUSTERS) {
    if (!cluster.members.includes(requiredCanonical)) {
      continue;
    }
    for (const peer of cluster.members) {
      if (peer !== requiredCanonical && studentSkillMap.has(peer)) {
        return studentSkillMap.get(peer) ?? peer;
      }
    }
  }
  return null;
}

const DEGREE_ALIASES: Record<string, string> = {
  btech: "btech",
  "b.tech": "btech",
  "b tech": "btech",
  "bachelor of technology": "btech",
  be: "be",
  "b.e": "be",
  "b.e.": "be",
  "b e": "be",
  "bachelor of engineering": "be",
  mtech: "mtech",
  "m.tech": "mtech",
  "m tech": "mtech",
  "master of technology": "mtech",
  me: "me",
  "m.e": "me",
  "m.e.": "me",
  "master of engineering": "me",
  mca: "mca",
  "master of computer applications": "mca",
  bca: "bca",
  "bachelor of computer applications": "bca",
  bsc: "bsc",
  "b.sc": "bsc",
  "b.sc.": "bsc",
  "bachelor of science": "bsc",
  msc: "msc",
  "m.sc": "msc",
  "m.sc.": "msc",
  "master of science": "msc",
  bba: "bba",
  mba: "mba",
  pgdm: "mba",
  phd: "phd",
  "ph.d": "phd",
  doctorate: "phd",
  diploma: "diploma",
  bachelor: "bachelor_any",
  bachelors: "bachelor_any",
  "bachelor's": "bachelor_any",
  "bachelor degree": "bachelor_any",
  undergraduate: "bachelor_any",
  ug: "bachelor_any",
  master: "master_any",
  masters: "master_any",
  "master's": "master_any",
  "master degree": "master_any",
  postgraduate: "master_any",
  pg: "master_any",
  any: "any_degree",
  "any degree": "any_degree",
  "any graduate": "any_degree",
  "all degrees": "any_degree"
};

const BACHELOR_SET = new Set(["btech", "be", "bca", "bsc", "bba", "bachelor_any"]);
const MASTER_SET = new Set(["mtech", "me", "mca", "msc", "mba", "master_any"]);

export function canonicalizeDegree(raw: string): string | null {
  const cleaned = raw.trim().toLowerCase().replace(/\s+/g, " ");
  if (!cleaned) return null;
  if (DEGREE_ALIASES[cleaned]) return DEGREE_ALIASES[cleaned];
  const compact = cleaned.replace(/[.\s]/g, "");
  return DEGREE_ALIASES[compact] ?? cleaned;
}

export function doesDegreeSatisfyRequirement(
  studentDegree: string,
  requiredDegrees: string[]
): boolean {
  const studentKey = canonicalizeDegree(studentDegree);
  if (!studentKey) return false;

  const normalizedReqs = requiredDegrees
    .map(canonicalizeDegree)
    .filter((v): v is string => Boolean(v));

  if (normalizedReqs.includes("any_degree")) {
    return true;
  }

  for (const req of normalizedReqs) {
    if (req === studentKey) return true;
    if (req === "bachelor_any" && BACHELOR_SET.has(studentKey)) return true;
    if (req === "master_any" && MASTER_SET.has(studentKey)) return true;
  }

  return false;
}

const BRANCH_ALIASES: Record<string, string> = {
  cse: "CSE",
  cs: "CSE",
  "computer science": "CSE",
  "computer science and engineering": "CSE",
  "computer science & engineering": "CSE",
  "computer engineering": "CSE",
  it: "IT",
  "information technology": "IT",
  "information science": "IT",
  ece: "ECE",
  electronics: "ECE",
  "electronics and communication": "ECE",
  "electronics & communication": "ECE",
  "electronics and communication engineering": "ECE",
  eee: "EEE",
  electrical: "EEE",
  "electrical engineering": "EEE",
  "electrical and electronics": "EEE",
  aiml: "AIML",
  "ai/ml": "AIML",
  "ai & ml": "AIML",
  "artificial intelligence": "AIML",
  "artificial intelligence and machine learning": "AIML",
  ds: "DATA_SCIENCE",
  "data science": "DATA_SCIENCE",
  me: "ME",
  mechanical: "ME",
  "mechanical engineering": "ME",
  ce: "CE",
  civil: "CE",
  "civil engineering": "CE",
  all: "ALL",
  "all branches": "ALL",
  any: "ALL",
  "any branch": "ALL",
  "all streams": "ALL"
};

export function canonicalizeBranch(raw: string): string | null {
  const cleaned = raw.trim().toLowerCase().replace(/\s+/g, " ");
  if (!cleaned) return null;
  if (BRANCH_ALIASES[cleaned]) return BRANCH_ALIASES[cleaned];
  if (cleaned.includes("computer science") || /\bcse\b/.test(cleaned)) {
    return "CSE";
  }
  if (cleaned.includes("information tech")) {
    return "IT";
  }
  if (cleaned.includes("electronics") && cleaned.includes("communication")) {
    return "ECE";
  }
  return cleaned.toUpperCase();
}

const CITY_GROUPS: Array<{ tokens: string[]; group: string }> = [
  { tokens: ["bengaluru", "bangalore", "blr"], group: "bengaluru" },
  { tokens: ["hyderabad", "hyd", "secunderabad"], group: "hyderabad" },
  { tokens: ["pune"], group: "pune" },
  { tokens: ["mumbai", "navi mumbai", "thane", "bombay"], group: "mumbai" },
  { tokens: ["chennai", "madras"], group: "chennai" },
  { tokens: ["kolkata", "calcutta"], group: "kolkata" },
  { tokens: ["ahmedabad", "gandhinagar"], group: "ahmedabad" },
  { tokens: ["gurugram", "gurgaon", "noida", "greater noida", "delhi", "new delhi", "delhi ncr", "ncr"], group: "delhi-ncr" },
  { tokens: ["remote", "work from home", "wfh", "anywhere in india", "pan india"], group: "remote" }
];

export function extractLocationGroups(raw: string): Set<string> {
  const lower = raw.trim().toLowerCase();
  const matched = new Set<string>();
  if (!lower) return matched;

  for (const entry of CITY_GROUPS) {
    if (entry.tokens.some((tok) => lower.includes(tok))) {
      matched.add(entry.group);
    }
  }

  if (matched.size === 0) {
    for (const part of lower.split(/[,\-/()]+/)) {
      const cleaned = part.trim();
      if (cleaned.length >= 3 && cleaned !== "india") {
        matched.add(cleaned);
      }
    }
  }
  return matched;
}

const MONTH_INDEX: Record<string, number> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11
};

function parseMonthYearToken(
  token: string,
  referenceDate: Date
): { month: number; year: number } | null {
  const cleaned = token.trim().toLowerCase();
  if (/^(present|current|now|till date)$/.test(cleaned)) {
    return {
      month: referenceDate.getUTCMonth(),
      year: referenceDate.getUTCFullYear()
    };
  }

  const monthYearMatch = cleaned.match(/^([a-z]+)\s*,?\s*(20\d{2})$/);
  if (monthYearMatch?.[1] && monthYearMatch[2]) {
    const month = MONTH_INDEX[monthYearMatch[1]];
    if (month !== undefined) {
      return { month, year: Number(monthYearMatch[2]) };
    }
  }

  const yearOnlyMatch = cleaned.match(/^(20\d{2})$/);
  if (yearOnlyMatch?.[1]) {
    return { month: 0, year: Number(yearOnlyMatch[1]) };
  }

  return null;
}

export function estimateExperienceYearsFromResume(
  experience: ResumeExperienceEntry[],
  referenceDate: Date = new Date()
): number {
  let totalMonths = 0;

  for (const entry of experience) {
    const rawDuration = (entry.duration ?? "").trim();
    if (!rawDuration) {
      continue;
    }

    const explicitYears = rawDuration.match(/(\d+(?:\.\d+)?)\s*(?:years?|yrs?)/i);
    if (explicitYears?.[1]) {
      totalMonths += Math.round(Number(explicitYears[1]) * 12);
      continue;
    }

    const explicitMonths = rawDuration.match(/(\d+)\s*(?:months?|mos?)/i);
    if (explicitMonths?.[1]) {
      totalMonths += Number(explicitMonths[1]);
      continue;
    }

    const rangeParts = rawDuration.split(/\s*[-–to]+\s*/i);
    if (rangeParts.length === 2 && rangeParts[0] && rangeParts[1]) {
      const start = parseMonthYearToken(rangeParts[0], referenceDate);
      const end = parseMonthYearToken(rangeParts[1], referenceDate);
      if (start && end) {
        const diffMonths =
          (end.year - start.year) * 12 + (end.month - start.month) + 1;
        if (diffMonths > 0 && diffMonths <= 240) {
          totalMonths += diffMonths;
        }
      }
    }
  }

  return Number((totalMonths / 12).toFixed(2));
}

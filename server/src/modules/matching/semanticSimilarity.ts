const EMBEDDING_DIM = 128;

const STOPWORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "you",
  "our",
  "your",
  "will",
  "are",
  "from",
  "that",
  "this",
  "into",
  "have",
  "has",
  "not",
  "all",
  "any",
  "role",
  "work",
  "team",
  "india",
  "company",
  "years",
  "year",
  "using",
  "strong",
  "good",
  "skills",
  "experience"
]);

/**
 * Deterministic domain synonym & concept expansion so paraphrased student
 * profiles/resumes and job descriptions align accurately without invoking
 * external LLM APIs on page loads.
 */
const CONCEPT_EXPANSIONS: Record<string, string[]> = {
  backend: ["api", "apis", "server", "services", "database", "http", "microservices"],
  frontend: ["ui", "client", "web", "browser", "components", "dom", "css"],
  fullstack: ["frontend", "backend", "api", "ui", "database", "web"],
  "full-stack": ["frontend", "backend", "api", "ui", "database", "web"],
  api: ["http", "rest", "endpoints", "backend", "services"],
  apis: ["http", "rest", "endpoints", "backend", "services"],
  rest: ["http", "api", "json", "backend"],
  restful: ["http", "api", "json", "backend"],
  react: ["frontend", "javascript", "typescript", "ui", "web"],
  nextjs: ["react", "frontend", "typescript", "ssr"],
  nodejs: ["javascript", "typescript", "backend", "express", "api"],
  express: ["nodejs", "backend", "api", "http"],
  python: ["fastapi", "django", "flask", "scripting", "data", "backend"],
  fastapi: ["python", "api", "backend", "rest"],
  django: ["python", "backend", "orm", "web"],
  flask: ["python", "backend", "api"],
  java: ["spring", "springboot", "jvm", "backend", "services"],
  springboot: ["java", "microservices", "backend", "api"],
  postgresql: ["postgres", "sql", "relational", "database"],
  postgres: ["postgresql", "sql", "relational", "database"],
  mysql: ["sql", "relational", "database"],
  mongodb: ["nosql", "database", "document"],
  redis: ["cache", "caching", "queue", "memory"],
  docker: ["containers", "devops", "deployment", "cloud"],
  kubernetes: ["containers", "orchestration", "cloud", "devops"],
  aws: ["cloud", "infrastructure", "devops"],
  ml: ["machine", "learning", "ai", "model", "data"],
  pytorch: ["machine", "learning", "deep", "ai", "python"],
  tensorflow: ["machine", "learning", "deep", "ai", "python"],
  intern: ["internship", "trainee", "student", "early-career"],
  internship: ["intern", "student", "early-career"],
  fresher: ["graduate", "entry", "junior", "campus"],
  engineer: ["developer", "engineering", "software", "sde"],
  developer: ["engineer", "software", "engineering", "coding"],
  sde: ["software", "engineer", "developer", "engineering"]
};

function fnv1a32(value: string, seed = 0x811c9dc5): number {
  let hash = seed >>> 0;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

function addHashedFeature(
  vector: Float64Array,
  feature: string,
  weight: number
): void {
  const index = fnv1a32(feature, 0x811c9dc5) % EMBEDDING_DIM;
  const sign = (fnv1a32(feature, 0x9e3779b1) & 1) === 0 ? 1 : -1;
  vector[index] = (vector[index] ?? 0) + sign * weight;
}

function tokenizeText(raw: string): string[] {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9+#.\-/\s]/g, " ")
    .split(/\s+/)
    .map((tok) => tok.replace(/^[-./]+|[-./]+$/g, ""))
    .filter((tok) => tok.length >= 2 && !STOPWORDS.has(tok));
}

export function computeSemanticEmbedding(text: string): number[] {
  const vector = new Float64Array(EMBEDDING_DIM);
  const tokens = tokenizeText(text);

  if (tokens.length === 0) {
    return Array.from(vector);
  }

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]!;
    addHashedFeature(vector, `u:${token}`, 2.0);

    const compact = token.replace(/[.-]/g, "");
    if (compact !== token && compact.length >= 2) {
      addHashedFeature(vector, `u:${compact}`, 1.5);
    }

    const expansions = CONCEPT_EXPANSIONS[token] ?? CONCEPT_EXPANSIONS[compact];
    if (expansions) {
      for (const concept of expansions) {
        addHashedFeature(vector, `c:${concept}`, 0.75);
      }
    }

    if (i + 1 < tokens.length) {
      addHashedFeature(vector, `b:${token}_${tokens[i + 1]}`, 1.25);
    }

    if (compact.length >= 4) {
      const padded = `#${compact}#`;
      for (let k = 0; k <= padded.length - 3; k++) {
        addHashedFeature(vector, `g:${padded.slice(k, k + 3)}`, 0.35);
      }
    }
  }

  let normSq = 0;
  for (let i = 0; i < EMBEDDING_DIM; i++) {
    const v = vector[i] ?? 0;
    normSq += v * v;
  }

  if (normSq === 0) {
    return Array.from(vector);
  }

  const norm = Math.sqrt(normSq);
  const result = new Array<number>(EMBEDDING_DIM);
  for (let i = 0; i < EMBEDDING_DIM; i++) {
    result[i] = Number(((vector[i] ?? 0) / norm).toFixed(6));
  }
  return result;
}

export function cosineSimilarity(
  vecA: readonly number[],
  vecB: readonly number[]
): number {
  const len = Math.min(vecA.length, vecB.length);
  if (len === 0) return 0;

  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    const a = vecA[i] ?? 0;
    const b = vecB[i] ?? 0;
    dot += a * b;
    normA += a * a;
    normB += b * b;
  }

  if (normA === 0 || normB === 0) return 0;
  const raw = dot / (Math.sqrt(normA) * Math.sqrt(normB));
  return Math.max(0, Math.min(1, Number(raw.toFixed(4))));
}

export function computeSemanticTextSimilarity(
  textA: string,
  textB: string
): number {
  if (!textA.trim() || !textB.trim()) return 0;
  return cosineSimilarity(
    computeSemanticEmbedding(textA),
    computeSemanticEmbedding(textB)
  );
}

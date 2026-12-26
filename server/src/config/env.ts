import path from "node:path";
import dotenv from "dotenv";
import { z } from "zod";

dotenv.config({ path: path.resolve(process.cwd(), ".env") });
dotenv.config({ path: path.resolve(process.cwd(), "..", ".env") });

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
    .default("info"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  REDIS_URL: z.string().url().optional().or(z.literal("")),
  CORS_ORIGINS: z.string().default("http://localhost:5173"),
  API_VERSION: z.string().default("v1"),
  SOCKET_CORS_ORIGIN: z.string().default("http://localhost:5173"),
  JWT_SECRET: z
    .string()
    .min(32, "JWT_SECRET must be at least 32 characters"),
  JWT_EXPIRES_IN: z.string().default("7d"),
  AUTH_COOKIE_NAME: z.string().min(1).default("likely_session"),
  COOKIE_SECURE: z
    .enum(["true", "false"])
    .optional()
    .transform((val) => (val === undefined ? undefined : val === "true")),
  COOKIE_SAME_SITE: z.enum(["lax", "strict", "none"]).optional(),
  COOKIE_DOMAIN: z.string().trim().optional().or(z.literal("")),
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(1),
  RATE_LIMIT_ENABLED: z
    .enum(["true", "false"])
    .optional()
    .transform((val) => (val === undefined ? undefined : val === "true")),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).max(3600000).default(60000),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().min(1).max(10000).default(120),
  AUTH_RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().min(1).max(1000).default(20),
  UPLOAD_RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().min(1).max(500).default(15),
  SENTRY_DSN: z.string().url().optional().or(z.literal("")),
  WORKER_HEARTBEAT_TTL_SECONDS: z.coerce.number().int().min(30).max(86400).default(21600),
  INGESTION_API_KEY: z.string().min(16).optional().or(z.literal("")),
  RAPIDAPI_KEY: z.string().optional().or(z.literal("")),
  RAPIDAPI_HOST: z
    .string()
    .trim()
    .default("company-career-sites-jobs-api1.p.rapidapi.com"),
  RAPIDAPI_ENDPOINT: z
    .string()
    .trim()
    .default("/api/public/v1/jobs"),
  INGESTION_ENABLED: z
    .enum(["true", "false"])
    .optional()
    .transform((val) => (val === undefined ? undefined : val === "true")),
  INGESTION_INTERVAL_MINUTES: z.coerce
    .number()
    .int()
    .min(5)
    .max(10080)
    .default(360),
  STORAGE_PROVIDER: z.enum(["local", "s3"]).default("local"),
  STORAGE_LOCAL_ROOT: z.string().default("./.storage/resumes"),
  RESUME_MAX_SIZE_MB: z.coerce.number().int().min(1).max(25).default(5),
  PYTHON_EXECUTABLE: z.string().min(1).default("python"),
  S3_BUCKET: z.string().optional().or(z.literal("")),
  S3_REGION: z.string().default("ap-south-1"),
  S3_ENDPOINT: z.string().optional().or(z.literal("")),
  S3_ACCESS_KEY_ID: z.string().optional().or(z.literal("")),
  S3_SECRET_ACCESS_KEY: z.string().optional().or(z.literal("")),
  ALERTS_ENABLED: z
    .enum(["true", "false"])
    .optional()
    .transform((val) => (val === undefined ? true : val === "true")),
  TELEGRAM_BOT_TOKEN: z.string().optional().or(z.literal("")),
  SMTP_HOST: z.string().optional().or(z.literal("")),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_USER: z.string().optional().or(z.literal("")),
  SMTP_PASS: z.string().optional().or(z.literal("")),
  SMTP_FROM: z.string().default("alerts@likely.invalid")
});

export type AppEnv = Omit<
  z.infer<typeof envSchema>,
  | "COOKIE_SECURE"
  | "COOKIE_SAME_SITE"
  | "RATE_LIMIT_ENABLED"
  | "INGESTION_ENABLED"
> & {
  corsOriginsList: string[];
  cookieSecure: boolean;
  cookieSameSite: "lax" | "strict" | "none";
  rateLimitEnabled: boolean;
  ingestionEnabled: boolean;
};

export const KNOWN_VERCEL_PRODUCTION_ORIGINS = [
  "https://likely-cyan.vercel.app",
  "https://client-taupe-seven-57.vercel.app",
  "https://client-santhoshreddynarra45-3425s-projects.vercel.app",
  "https://client-git-main-santhoshreddynarra45-3425s-projects.vercel.app",
  "https://likely-*-santhoshreddynarra45-3425s-projects.vercel.app",
  "https://client-*-santhoshreddynarra45-3425s-projects.vercel.app"
] as const;

export function parseEnv(rawEnv: Record<string, string | undefined>): AppEnv {
  const parsed = envSchema.safeParse(rawEnv);

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${details}`);
  }

  const configuredOrigins = parsed.data.CORS_ORIGINS.split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter(Boolean);

  const corsOriginsList =
    parsed.data.NODE_ENV === "production"
      ? Array.from(
          new Set([...configuredOrigins, ...KNOWN_VERCEL_PRODUCTION_ORIGINS])
        )
      : configuredOrigins;

  const cookieSameSite =
    parsed.data.COOKIE_SAME_SITE ??
    (parsed.data.NODE_ENV === "production" ? "none" : "lax");
  const cookieSecure =
    cookieSameSite === "none"
      ? true
      : (parsed.data.COOKIE_SECURE ?? parsed.data.NODE_ENV === "production");

  const rateLimitEnabled =
    parsed.data.RATE_LIMIT_ENABLED ?? parsed.data.NODE_ENV !== "test";

  const ingestionEnabled =
    parsed.data.INGESTION_ENABLED ?? parsed.data.NODE_ENV !== "test";

  return {
    NODE_ENV: parsed.data.NODE_ENV,
    PORT: parsed.data.PORT,
    LOG_LEVEL: parsed.data.LOG_LEVEL,
    DATABASE_URL: parsed.data.DATABASE_URL,
    REDIS_URL: parsed.data.REDIS_URL || undefined,
    CORS_ORIGINS: parsed.data.CORS_ORIGINS,
    API_VERSION: parsed.data.API_VERSION,
    SOCKET_CORS_ORIGIN: parsed.data.SOCKET_CORS_ORIGIN,
    JWT_SECRET: parsed.data.JWT_SECRET,
    JWT_EXPIRES_IN: parsed.data.JWT_EXPIRES_IN,
    AUTH_COOKIE_NAME: parsed.data.AUTH_COOKIE_NAME,
    COOKIE_DOMAIN: parsed.data.COOKIE_DOMAIN || undefined,
    TRUST_PROXY: parsed.data.TRUST_PROXY,
    RATE_LIMIT_WINDOW_MS: parsed.data.RATE_LIMIT_WINDOW_MS,
    RATE_LIMIT_MAX_REQUESTS: parsed.data.RATE_LIMIT_MAX_REQUESTS,
    AUTH_RATE_LIMIT_MAX_REQUESTS: parsed.data.AUTH_RATE_LIMIT_MAX_REQUESTS,
    UPLOAD_RATE_LIMIT_MAX_REQUESTS: parsed.data.UPLOAD_RATE_LIMIT_MAX_REQUESTS,
    SENTRY_DSN: parsed.data.SENTRY_DSN || undefined,
    WORKER_HEARTBEAT_TTL_SECONDS: parsed.data.WORKER_HEARTBEAT_TTL_SECONDS,
    INGESTION_API_KEY: parsed.data.INGESTION_API_KEY || undefined,
    RAPIDAPI_KEY: parsed.data.RAPIDAPI_KEY || undefined,
    RAPIDAPI_HOST: parsed.data.RAPIDAPI_HOST,
    RAPIDAPI_ENDPOINT: parsed.data.RAPIDAPI_ENDPOINT.startsWith("/")
      ? parsed.data.RAPIDAPI_ENDPOINT
      : `/${parsed.data.RAPIDAPI_ENDPOINT}`,
    INGESTION_INTERVAL_MINUTES: parsed.data.INGESTION_INTERVAL_MINUTES,
    ingestionEnabled,
    STORAGE_PROVIDER: parsed.data.STORAGE_PROVIDER,
    STORAGE_LOCAL_ROOT: parsed.data.STORAGE_LOCAL_ROOT,
    RESUME_MAX_SIZE_MB: parsed.data.RESUME_MAX_SIZE_MB,
    PYTHON_EXECUTABLE: parsed.data.PYTHON_EXECUTABLE,
    S3_BUCKET: parsed.data.S3_BUCKET || undefined,
    S3_REGION: parsed.data.S3_REGION,
    S3_ENDPOINT: parsed.data.S3_ENDPOINT || undefined,
    S3_ACCESS_KEY_ID: parsed.data.S3_ACCESS_KEY_ID || undefined,
    S3_SECRET_ACCESS_KEY: parsed.data.S3_SECRET_ACCESS_KEY || undefined,
    ALERTS_ENABLED: parsed.data.ALERTS_ENABLED,
    TELEGRAM_BOT_TOKEN: parsed.data.TELEGRAM_BOT_TOKEN || undefined,
    SMTP_HOST: parsed.data.SMTP_HOST || undefined,
    SMTP_PORT: parsed.data.SMTP_PORT,
    SMTP_USER: parsed.data.SMTP_USER || undefined,
    SMTP_PASS: parsed.data.SMTP_PASS || undefined,
    SMTP_FROM: parsed.data.SMTP_FROM,
    corsOriginsList,
    cookieSecure,
    cookieSameSite,
    rateLimitEnabled
  };
}

let cachedEnv: AppEnv | null = null;

export function isCorsOriginAllowed(
  origin: string,
  allowedPatterns: string[],
  nodeEnv: AppEnv["NODE_ENV"]
): boolean {
  const normalizedOrigin = origin.trim().replace(/\/+$/, "");
  if (!normalizedOrigin) return false;

  if (
    nodeEnv !== "production" &&
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(normalizedOrigin)
  ) {
    return true;
  }

  for (const rawPattern of allowedPatterns) {
    const pattern = rawPattern.trim().replace(/\/+$/, "");
    if (!pattern || pattern === "*") continue;

    if (!pattern.includes("*")) {
      if (normalizedOrigin.toLowerCase() === pattern.toLowerCase()) {
        return true;
      }
      continue;
    }

    // Allow wildcard subdomain/label matching (e.g. https://likely-*-team.vercel.app)
    const escaped = pattern
      .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
      .replace(/\*/g, "[a-z0-9-]+");
    if (new RegExp(`^${escaped}$`, "i").test(normalizedOrigin)) {
      return true;
    }
  }

  return false;
}

export function getEnv(): AppEnv {
  if (!cachedEnv) {
    cachedEnv = parseEnv(process.env);
  }
  return cachedEnv;
}

export function resetEnvCacheForTests(): void {
  cachedEnv = null;
}

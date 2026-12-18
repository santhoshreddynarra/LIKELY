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
  INGESTION_API_KEY: z.string().min(16).optional().or(z.literal("")),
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

export type AppEnv = Omit<z.infer<typeof envSchema>, "COOKIE_SECURE"> & {
  corsOriginsList: string[];
  cookieSecure: boolean;
};

export function parseEnv(rawEnv: Record<string, string | undefined>): AppEnv {
  const parsed = envSchema.safeParse(rawEnv);

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${details}`);
  }

  const corsOriginsList = parsed.data.CORS_ORIGINS.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  const cookieSecure =
    parsed.data.COOKIE_SECURE ?? parsed.data.NODE_ENV === "production";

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
    INGESTION_API_KEY: parsed.data.INGESTION_API_KEY || undefined,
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
    cookieSecure
  };
}

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (!cachedEnv) {
    cachedEnv = parseEnv(process.env);
  }
  return cachedEnv;
}

export function resetEnvCacheForTests(): void {
  cachedEnv = null;
}

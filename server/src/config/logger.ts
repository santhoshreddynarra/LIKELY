import pino, { type Logger } from "pino";
import { getEnv } from "./env";

let loggerInstance: Logger | null = null;

export function getLogger(): Logger {
  if (loggerInstance) {
    return loggerInstance;
  }

  const env = getEnv();
  const isDev = env.NODE_ENV === "development";

  loggerInstance = pino({
    level: env.NODE_ENV === "test" ? "silent" : env.LOG_LEVEL,
    base: {
      service: "likely-api",
      env: env.NODE_ENV
    },
    redact: {
      paths: [
        "req.headers.authorization",
        "req.headers.cookie",
        "req.headers['x-rapidapi-key']",
        "password",
        "*.password",
        "*.passwordHash",
        "*.token",
        "*.jwt",
        "*.secret",
        "*.apiKey"
      ],
      censor: "[REDACTED]"
    },
    ...(isDev
      ? {
          transport: {
            target: "pino-pretty",
            options: {
              colorize: true,
              translateTime: "SYS:standard",
              ignore: "pid,hostname"
            }
          }
        }
      : {})
  });

  return loggerInstance;
}

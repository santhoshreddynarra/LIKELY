import { getEnv } from "../config/env";
import { getLogger } from "../config/logger";

export interface TrackedErrorIncident {
  id: string;
  requestId?: string;
  path?: string;
  method?: string;
  statusCode: number;
  message: string;
  timestamp: string;
}

const MAX_RECENT_ERRORS = 50;
const recentErrors: TrackedErrorIncident[] = [];
let eventCounter = 0;

function parseSentryEnvelopeUrl(
  dsn: string
): { endpoint: string; authHeader: string } | null {
  try {
    const parsed = new URL(dsn);
    const publicKey = parsed.username;
    const projectId = parsed.pathname.replace(/^\/+/, "");
    if (!publicKey || !projectId) {
      return null;
    }
    const basePath = `${parsed.protocol}//${parsed.host}`;
    return {
      endpoint: `${basePath}/api/${projectId}/envelope/`,
      authHeader: `Sentry sentry_version=7, sentry_key=${publicKey}, sentry_client=likely-api/0.1.0`
    };
  } catch {
    return null;
  }
}

async function dispatchToSentry(
  dsn: string,
  err: Error,
  incident: TrackedErrorIncident
): Promise<void> {
  const parsed = parseSentryEnvelopeUrl(dsn);
  if (!parsed) return;

  const eventId = incident.id.replace(/[^a-f0-9]/gi, "").padEnd(32, "0").slice(0, 32);
  const envelopeHeader = JSON.stringify({
    event_id: eventId,
    sent_at: incident.timestamp,
    dsn
  });
  const itemHeader = JSON.stringify({ type: "event" });
  const payload = JSON.stringify({
    event_id: eventId,
    timestamp: incident.timestamp,
    platform: "node",
    level: "error",
    environment: getEnv().NODE_ENV,
    server_name: "likely-api",
    message: err.message,
    tags: {
      statusCode: String(incident.statusCode),
      ...(incident.requestId ? { requestId: incident.requestId } : {})
    },
    request: incident.path
      ? {
          url: incident.path,
          method: incident.method ?? "UNKNOWN"
        }
      : undefined
  });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2000);
  try {
    await fetch(parsed.endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-sentry-envelope",
        "X-Sentry-Auth": parsed.authHeader
      },
      body: `${envelopeHeader}\n${itemHeader}\n${payload}`,
      signal: controller.signal
    });
  } catch {
    // Error tracking must never trigger cascading failures
  } finally {
    clearTimeout(timeout);
  }
}

export function captureServerException(
  err: unknown,
  context: {
    requestId?: string;
    path?: string;
    method?: string;
    statusCode?: number;
  }
): TrackedErrorIncident {
  const env = getEnv();
  const logger = getLogger();
  const normalizedErr =
    err instanceof Error ? err : new Error(typeof err === "string" ? err : "Unknown error");

  eventCounter += 1;
  const incident: TrackedErrorIncident = {
    id: `err-${Date.now()}-${eventCounter}`,
    requestId: context.requestId,
    path: context.path,
    method: context.method,
    statusCode: context.statusCode ?? 500,
    message: normalizedErr.message,
    timestamp: new Date().toISOString()
  };

  recentErrors.unshift(incident);
  if (recentErrors.length > MAX_RECENT_ERRORS) {
    recentErrors.length = MAX_RECENT_ERRORS;
  }

  logger.error(
    {
      incidentId: incident.id,
      requestId: incident.requestId,
      path: incident.path,
      statusCode: incident.statusCode
    },
    "Captured tracked error incident"
  );

  if (env.SENTRY_DSN) {
    void dispatchToSentry(env.SENTRY_DSN, normalizedErr, incident);
  }

  return incident;
}

export function getErrorTrackingStatus(): {
  errorTrackingEnabled: boolean;
  recentErrorCount: number;
  recentErrors: TrackedErrorIncident[];
} {
  const env = getEnv();
  return {
    errorTrackingEnabled: Boolean(env.SENTRY_DSN),
    recentErrorCount: recentErrors.length,
    recentErrors: [...recentErrors]
  };
}

export function resetErrorTrackerForTests(): void {
  recentErrors.length = 0;
  eventCounter = 0;
}

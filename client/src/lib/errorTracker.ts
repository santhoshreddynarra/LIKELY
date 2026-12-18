export interface ClientErrorReport {
  message: string;
  source: string;
  timestamp: string;
  stack?: string;
}

const recentClientErrors: ClientErrorReport[] = [];

export function reportClientError(err: unknown, source = "ui"): void {
  const normalized =
    err instanceof Error ? err : new Error(typeof err === "string" ? err : "Unexpected client error");

  const entry: ClientErrorReport = {
    message: normalized.message,
    source,
    timestamp: new Date().toISOString(),
    stack: normalized.stack
  };

  recentClientErrors.unshift(entry);
  if (recentClientErrors.length > 25) {
    recentClientErrors.length = 25;
  }

  const sentryDsn = import.meta.env.VITE_SENTRY_DSN as string | undefined;
  if (sentryDsn && typeof fetch === "function") {
    try {
      const parsed = new URL(sentryDsn);
      const publicKey = parsed.username;
      const projectId = parsed.pathname.replace(/^\/+/, "");
      if (publicKey && projectId) {
        const endpoint = `${parsed.protocol}//${parsed.host}/api/${projectId}/envelope/`;
        const envelopeHeader = JSON.stringify({
          sent_at: entry.timestamp,
          dsn: sentryDsn
        });
        const itemHeader = JSON.stringify({ type: "event" });
        const payload = JSON.stringify({
          timestamp: entry.timestamp,
          platform: "javascript",
          level: "error",
          message: normalized.message,
          tags: { source }
        });
        void fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-sentry-envelope",
            "X-Sentry-Auth": `Sentry sentry_version=7, sentry_key=${publicKey}, sentry_client=likely-client/0.1.0`
          },
          body: `${envelopeHeader}\n${itemHeader}\n${payload}`,
          keepalive: true
        }).catch(() => undefined);
      }
    } catch {
      // Ignore malformed DSN cleanly
    }
  }
}

export function installGlobalClientErrorHandlers(): () => void {
  const onError = (event: ErrorEvent) => {
    reportClientError(event.error ?? event.message, "window.error");
  };
  const onUnhandledRejection = (event: PromiseRejectionEvent) => {
    reportClientError(event.reason, "window.unhandledrejection");
  };

  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onUnhandledRejection);
  return () => {
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onUnhandledRejection);
  };
}

export function getRecentClientErrors(): ClientErrorReport[] {
  return [...recentClientErrors];
}

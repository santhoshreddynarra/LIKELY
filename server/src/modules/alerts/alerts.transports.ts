import {
  sanitizeExternalJobUrl,
  type NotificationSummary
} from "@likely/shared";
import nodemailer, { type Transporter } from "nodemailer";
import { getEnv } from "../../config/env";
import { getLogger } from "../../config/logger";
import { emitNotificationToUser } from "../../services/socket";

export class TransientDeliveryError extends Error {
  readonly retryable = true;
  readonly retryAfterMs?: number;

  constructor(message: string, retryAfterMs?: number) {
    super(message);
    this.name = "TransientDeliveryError";
    this.retryAfterMs = retryAfterMs;
  }
}

export class PermanentDeliveryError extends Error {
  readonly retryable = false;

  constructor(message: string) {
    super(message);
    this.name = "PermanentDeliveryError";
  }
}

export interface ChannelAlertPayload {
  studentName: string;
  jobTitle: string;
  companyName: string;
  location: string;
  workMode: string;
  applyUrl: string;
  notification: NotificationSummary;
}

export interface EmailAlertPayload extends ChannelAlertPayload {
  toEmail: string;
}

export interface TelegramAlertPayload extends ChannelAlertPayload {
  chatId: string;
}

export interface AlertDeliveryTransports {
  sendInApp(
    userId: string,
    notification: NotificationSummary,
    unreadCount: number
  ): Promise<{ delivered: boolean }>;
  sendEmail(payload: EmailAlertPayload): Promise<{ messageId: string }>;
  sendTelegram(payload: TelegramAlertPayload): Promise<{ messageId: string }>;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function buildEmailAlertContent(payload: EmailAlertPayload): {
  subject: string;
  text: string;
  html: string;
  safeApplyUrl: string | null;
} {
  const safeApplyUrl = sanitizeExternalJobUrl(payload.applyUrl);
  const subject = `[Likely] ${payload.notification.title}`;
  const scoreLine =
    payload.notification.matchScore !== null
      ? `Match Score: ${payload.notification.matchScore}/100 | Status: ${payload.notification.eligibilityStatus ?? "UNKNOWN"}`
      : "Personalized Opportunity Alert";

  const actionHtml = safeApplyUrl
    ? `<a href="${escapeHtml(safeApplyUrl)}" style="display:inline-block;padding:10px 16px;background:#1E4FD8;color:#fff;text-decoration:none;border-radius:8px;font-weight:600;">
          Review &amp; Apply on Official Site
        </a>`
    : `<p style="margin: 0; font-size: 13px; color: #525866;">Application link unavailable</p>`;

  const html = `
      <div style="font-family: Inter, Arial, sans-serif; color: #16181d; max-width: 600px;">
        <h2 style="margin-bottom: 6px;">${escapeHtml(payload.jobTitle)}</h2>
        <p style="margin: 0 0 12px; color: #525866;">
          ${escapeHtml(payload.companyName)} &middot; ${escapeHtml(payload.location)} (${escapeHtml(payload.workMode)})
        </p>
        <p style="margin: 0 0 12px; font-weight: 600; color: #1E4FD8;">${escapeHtml(scoreLine)}</p>
        <p style="margin: 0 0 16px; line-height: 1.5;">${escapeHtml(payload.notification.body)}</p>
        ${actionHtml}
      </div>
    `.trim();

  const text = safeApplyUrl
    ? `${payload.jobTitle} at ${payload.companyName}\n${scoreLine}\n\n${payload.notification.body}\nApply: ${safeApplyUrl}`
    : `${payload.jobTitle} at ${payload.companyName}\n${scoreLine}\n\n${payload.notification.body}\nApplication link unavailable`;

  return { subject, text, html, safeApplyUrl };
}

export function buildTelegramAlertContent(payload: TelegramAlertPayload): {
  text: string;
  safeApplyUrl: string | null;
} {
  const safeApplyUrl = sanitizeExternalJobUrl(payload.applyUrl);
  const scoreText =
    payload.notification.matchScore !== null
      ? `${payload.notification.matchScore}% (${payload.notification.eligibilityStatus ?? "UNKNOWN"})`
      : "Matched";

  const linkLine = safeApplyUrl
    ? `<a href="${escapeHtml(safeApplyUrl)}">Official Application Link</a>`
    : `Application link unavailable`;

  const text = [
    `<b>Likely Opportunity Alert</b>`,
    `<b>${escapeHtml(payload.jobTitle)}</b> — ${escapeHtml(payload.companyName)}`,
    `Location: ${escapeHtml(payload.location)} (${escapeHtml(payload.workMode)})`,
    `Eligibility &amp; Score: <code>${escapeHtml(scoreText)}</code>`,
    ``,
    escapeHtml(payload.notification.body),
    linkLine
  ].join("\n");

  return { text, safeApplyUrl };
}

let cachedSmtpTransporter: Transporter | null = null;

function getOrCreateSmtpTransporter(): Transporter | null {
  const env = getEnv();
  if (!env.SMTP_HOST) {
    return null;
  }

  if (!cachedSmtpTransporter) {
    cachedSmtpTransporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 10000,
      ...(env.SMTP_USER && env.SMTP_PASS
        ? {
            auth: {
              user: env.SMTP_USER,
              pass: env.SMTP_PASS
            }
          }
        : {})
    });
  }

  return cachedSmtpTransporter;
}

export const defaultAlertTransports: AlertDeliveryTransports = {
  async sendInApp(userId, notification, unreadCount) {
    const emitted = emitNotificationToUser(userId, {
      notification,
      unreadCount
    });
    return { delivered: emitted };
  },

  async sendEmail(payload) {
    const env = getEnv();
    const logger = getLogger();

    if (!payload.toEmail || !payload.toEmail.includes("@")) {
      throw new PermanentDeliveryError("Invalid recipient email address");
    }

    const { subject, text, html } = buildEmailAlertContent(payload);

    const transporter = getOrCreateSmtpTransporter();
    if (!transporter) {
      logger.info(
        {
          channel: "EMAIL",
          to: payload.toEmail,
          jobId: payload.notification.jobId,
          subject
        },
        "SMTP_HOST not configured; simulated email notification delivery"
      );
      return { messageId: `dev-email-${payload.notification.id}` };
    }

    try {
      const info = await transporter.sendMail({
        from: env.SMTP_FROM,
        to: payload.toEmail,
        subject,
        text,
        html
      });
      return { messageId: info.messageId || `smtp-${Date.now()}` };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const responseCode =
        typeof err === "object" && err !== null && "responseCode" in err
          ? Number((err as { responseCode: unknown }).responseCode)
          : 0;
      if (responseCode === 550 || responseCode === 553) {
        throw new PermanentDeliveryError(message);
      }
      throw new TransientDeliveryError(message);
    }
  },

  async sendTelegram(payload) {
    const env = getEnv();
    const logger = getLogger();

    const chatId = payload.chatId.trim();
    if (!chatId) {
      throw new PermanentDeliveryError("Telegram chat ID is required");
    }

    const { text } = buildTelegramAlertContent(payload);

    if (!env.TELEGRAM_BOT_TOKEN) {
      logger.info(
        {
          channel: "TELEGRAM",
          chatId,
          jobId: payload.notification.jobId
        },
        "TELEGRAM_BOT_TOKEN not configured; simulated Telegram opt-in delivery"
      );
      return { messageId: `dev-tg-${payload.notification.id}` };
    }

    try {
      const response = await fetch(
        `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: chatId,
            text,
            parse_mode: "HTML",
            disable_web_page_preview: true
          }),
          signal: AbortSignal.timeout(10000)
        }
      );

      if (response.status === 429) {
        const retryBody = (await response.json().catch(() => ({}))) as {
          parameters?: { retry_after?: number };
        };
        const retrySec = retryBody.parameters?.retry_after ?? 5;
        throw new TransientDeliveryError(
          `Telegram API rate limited (429); retry after ${retrySec}s`,
          retrySec * 1000
        );
      }

      if (response.status === 400 || response.status === 403 || response.status === 404) {
        const errText = await response.text().catch(() => "");
        throw new PermanentDeliveryError(
          `Telegram delivery rejected (${response.status}): ${errText.slice(0, 200)}`
        );
      }

      if (!response.ok) {
        throw new TransientDeliveryError(
          `Telegram API temporary error (${response.status})`
        );
      }

      const data = (await response.json()) as {
        result?: { message_id?: number };
      };
      return {
        messageId: String(data.result?.message_id ?? `tg-${Date.now()}`)
      };
    } catch (err) {
      if (
        err instanceof PermanentDeliveryError ||
        err instanceof TransientDeliveryError
      ) {
        throw err;
      }
      throw new TransientDeliveryError(
        err instanceof Error ? err.message : String(err)
      );
    }
  }
};

let activeTransports: AlertDeliveryTransports = defaultAlertTransports;

export function getAlertTransports(): AlertDeliveryTransports {
  return activeTransports;
}

export function setAlertTransportsForTests(
  overrides: Partial<AlertDeliveryTransports> | null
): void {
  if (!overrides) {
    activeTransports = defaultAlertTransports;
    return;
  }
  activeTransports = {
    ...defaultAlertTransports,
    ...overrides
  };
}

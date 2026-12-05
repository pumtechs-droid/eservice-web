import "server-only";

import { randomUUID } from "node:crypto";
import nodemailer from "nodemailer";

type QuotationEmailInput = {
  to: string;
  customerName: string;
  quotationNumber: string;
  amount: string;
  validUntil: string;
  description?: string | null;
};

export type AdminNotificationEmailInput = {
  id: string;
  to: string;
  eventType: string;
  subject: string;
  details: Record<string, string>;
  occurredAt: Date;
  occurrences: number;
};

type TransactionalEmailInput = {
  idempotencyKey: string;
  to: string;
  subject: string;
  html: string;
  text?: string;
};

type TransactionalEmailDelivery = {
  provider: "SMTP";
  messageId: string;
};

const REQUIRED_SMTP_SETTINGS = [
  "SMTP_HOST",
  "SMTP_PORT",
  "SMTP_USER",
  "SMTP_PASS",
] as const;

export function getMissingSmtpSettings() {
  return REQUIRED_SMTP_SETTINGS.filter(
    (name) => !process.env[name]?.trim()
  );
}

export function getSmtpConfigurationError() {
  const missing = getMissingSmtpSettings();
  if (missing.length > 0) {
    return `Missing SMTP settings: ${missing.join(", ")}.`;
  }

  const port = Number(process.env.SMTP_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return "SMTP_PORT must be an integer between 1 and 65535.";
  }

  const secure = process.env.SMTP_SECURE?.trim().toLowerCase();
  if (secure && secure !== "true" && secure !== "false") {
    return "SMTP_SECURE must be either true or false.";
  }

  return null;
}

export function isSmtpFailureDefinitelyRejected(error: unknown) {
  if (typeof error !== "object" || error === null) return false;
  if ("code" in error && error.code === "SMTP_CONFIGURATION_ERROR") {
    return true;
  }
  if ("code" in error && error.code === "EMAIL_CONFIGURATION_ERROR") {
    return true;
  }
  if ("code" in error && error.code === "SMTP_RECIPIENT_REJECTED") {
    return true;
  }
  return (
    "responseCode" in error &&
    typeof error.responseCode === "number" &&
    error.responseCode >= 400 &&
    error.responseCode <= 599
  );
}

export function getSmtpFailureCode(error: unknown) {
  if (typeof error !== "object" || error === null) return "SMTP_ERROR";
  if ("code" in error && typeof error.code === "string") {
    return error.code;
  }
  return "SMTP_ERROR";
}

export function getSmtpResponseCode(error: unknown) {
  if (
    typeof error === "object" &&
    error !== null &&
    "responseCode" in error &&
    typeof error.responseCode === "number"
  ) {
    return error.responseCode;
  }
  return undefined;
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };

    return entities[character];
  });
}

function htmlToText(html: string) {
  const entities: Record<string, string> = {
    "&nbsp;": " ",
    "&amp;": "&",
    "&lt;": "<",
    "&gt;": ">",
    "&quot;": '"',
    "&#39;": "'",
  };

  return html
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>|<\/(p|div|tr|h[1-6]|li)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(nbsp|amp|lt|gt|quot);|&#39;/g, (entity) => entities[entity] ?? entity)
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function getEmailBrandHtml() {
  const appUrlValue = process.env.APP_URL?.trim();
  if (!appUrlValue) {
    return "<h1 style=\"color:#061b42\">E-SERVICE HUB &amp; DIGITAL CYBER</h1>";
  }

  let appUrl: URL;
  try {
    appUrl = new URL(appUrlValue);
  } catch {
    const error = new Error(
      "APP_URL must be a valid public application origin."
    ) as Error & { code: string };
    error.code = "EMAIL_CONFIGURATION_ERROR";
    throw error;
  }

  if (
    appUrl.username ||
    appUrl.password ||
    appUrl.search ||
    appUrl.hash ||
    appUrl.pathname !== "/" ||
    !["https:", "http:"].includes(appUrl.protocol) ||
    (process.env.NODE_ENV === "production" && appUrl.protocol !== "https:")
  ) {
    const error = new Error(
      "APP_URL must be a public origin without credentials, path, query, or fragment; production must use HTTPS."
    ) as Error & { code: string };
    error.code = "EMAIL_CONFIGURATION_ERROR";
    throw error;
  }

  const logoUrl = escapeHtml(new URL("/logo.jpeg", appUrl.origin).toString());
  return `<img src="${logoUrl}" alt="E-SERVICE HUB &amp; DIGITAL CYBER logo" width="140" style="display:block;width:140px;height:auto;margin-bottom:16px" />`;
}

function getTransactionalEmailProviderLabel() {
  return getSmtpConfigurationError() ? "SMTP not configured" : "SMTP";
}
export function isTransactionalEmailConfigured() {
  return getSmtpConfigurationError() === null;
}

async function sendWithSmtp(input: TransactionalEmailInput) {
  const configurationError = getSmtpConfigurationError();
  if (configurationError) {
    const error = new Error(configurationError) as Error & { code: string };
    error.code = "SMTP_CONFIGURATION_ERROR";
    throw error;
  }

  const host = process.env.SMTP_HOST?.trim();
  const port = Number(process.env.SMTP_PORT);
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS;
  const from = process.env.SMTP_FROM?.trim() || user;
  const secureSetting = process.env.SMTP_SECURE?.trim().toLowerCase();
  const secure = secureSetting
    ? secureSetting === "true"
    : port === 465;

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure,
    requireTLS: !secure,
    auth: { user, pass },
    connectionTimeout: 20000,
    greetingTimeout: 20000,
    socketTimeout: 20000,
  });

  const result = await transporter.sendMail({
    from,
    to: input.to,
    subject: input.subject,
    html: input.html,
    text: input.text?.trim() || htmlToText(input.html),
    messageId: `<${input.idempotencyKey}@eservice-hub.local>`,
  });

  if (result.accepted.length !== 1 || result.rejected.length !== 0) {
    const error = new Error("SMTP did not accept the intended recipient.") as Error & {
      code: string;
      responseCode?: number;
    };
    error.code = "SMTP_RECIPIENT_REJECTED";
    if (typeof result.responseCode === "number") {
      error.responseCode = result.responseCode;
    }
    throw error;
  }

  return {
    provider: "SMTP",
    messageId: result.messageId,
  } satisfies TransactionalEmailDelivery;
}

export async function sendTransactionalEmail(input: TransactionalEmailInput) {
  if (!input.to.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.to)) {
    throw new Error("A valid recipient email address is required.");
  }

  return sendWithSmtp(input);
}
export async function sendAdminNotificationEmail(
  input: AdminNotificationEmailInput
) {
  const detailRows = Object.entries(input.details)
    .map(
      ([key, value]) =>
        `<tr><th style="padding:8px 12px;text-align:left;border-bottom:1px solid #e5eaf1">${escapeHtml(key)}</th><td style="padding:8px 12px;border-bottom:1px solid #e5eaf1">${escapeHtml(value)}</td></tr>`
    )
    .join("");
  const occurrenceNotice =
    input.occurrences > 1
      ? `<p>This alert represents ${input.occurrences} similar security events in a short period.</p>`
      : "";

  return sendTransactionalEmail({
    idempotencyKey: `system-notification-${input.id}`,
    to: input.to,
    subject: `[E-SERVICE HUB] ${input.subject}`,
    html: `
        <div style="font-family:Arial,sans-serif;color:#192b46;max-width:620px;margin:auto">
          ${getEmailBrandHtml()}
          <h2>${escapeHtml(input.subject)}</h2>
          <p><strong>Event:</strong> ${escapeHtml(input.eventType)}</p>
          <p><strong>Time:</strong> ${escapeHtml(input.occurredAt.toISOString())}</p>
          ${occurrenceNotice}
          <table style="width:100%;border-collapse:collapse">${detailRows}</table>
          <p style="color:#748198;font-size:12px">Automated system activity alert.</p>
        </div>
      `,
  });
}

export async function sendAdminPasswordResetEmail(to: string, resetUrl: string) {
  const safeResetUrl = escapeHtml(resetUrl);

  await sendTransactionalEmail({
    idempotencyKey: `admin-password-reset-${randomUUID()}`,
    to,
    subject: "Reset your E-SERVICE HUB administrator password",
    html: `
        <div style="font-family:Arial,sans-serif;color:#192b46;max-width:620px;margin:auto">
          ${getEmailBrandHtml()}
          <h2>Administrator password reset</h2>
          <p>A password reset was requested for the super administrator account.</p>
          <p><a href="${safeResetUrl}" style="display:inline-block;background:#061b42;color:#fff;padding:13px 20px;border-radius:8px;text-decoration:none">Reset password</a></p>
          <p>This one-time link expires in 20 minutes. If you did not request it, you can ignore this email.</p>
        </div>
      `,
  });
}

export async function sendQuotationEmail(input: QuotationEmailInput) {
  const delivery = await sendTransactionalEmail({
    idempotencyKey: `quotation-${input.quotationNumber}`,
    to: input.to,
    subject: `Quotation ${input.quotationNumber} from E-SERVICE HUB`,
    html: `
      <div style="font-family:Arial,sans-serif;color:#192b46;max-width:620px;margin:auto">
        ${getEmailBrandHtml()}
        <p>Hello ${escapeHtml(input.customerName)},</p>
        <p>Your quotation <strong>${input.quotationNumber}</strong> is ready.</p>
        <p><strong>Amount:</strong> ${escapeHtml(input.amount)}</p>
        <p><strong>Valid until:</strong> ${escapeHtml(input.validUntil)}</p>
        ${input.description ? `<p>${escapeHtml(input.description)}</p>` : ""}
        <p>Please keep this quotation for your records. Reply to this email if you have questions.</p>
        <p><strong>Quality. Commitment. Excellence.</strong></p>
      </div>
    `,
  });

  return {
    accepted: true,
    provider: delivery.provider,
    messageId: delivery.messageId,
  };
}

export { getTransactionalEmailProviderLabel };



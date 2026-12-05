import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

import {
  getSmtpConfigurationError,
  getSmtpFailureCode,
  sendTransactionalEmail,
} from "@/lib/email";
import { hashNewsletterToken } from "@/lib/newsletter";
import { consumePublicRateLimit } from "@/lib/public-rate-limit";
import { prisma } from "@/lib/prisma";

const genericMessage =
  "If this address can be subscribed, a confirmation email is on its way.";

function response(success: boolean, message: string, status = 200) {
  return NextResponse.json(
    { success, message },
    { status, headers: { "Cache-Control": "no-store" } }
  );
}

function getPublicOrigin(request: NextRequest) {
  const configuredOrigin = process.env.APP_URL?.trim();
  if (!configuredOrigin) {
    return process.env.NODE_ENV === "production"
      ? null
      : request.nextUrl.origin;
  }

  let url: URL;
  try {
    url = new URL(configuredOrigin);
  } catch {
    return null;
  }

  if (
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash ||
    !["http:", "https:"].includes(url.protocol) ||
    (process.env.NODE_ENV === "production" && url.protocol !== "https:")
  ) {
    return null;
  }
  return url.origin;
}

export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== request.nextUrl.origin) {
    return response(false, "Invalid request origin.", 403);
  }

  let rateLimit;
  try {
    rateLimit = await consumePublicRateLimit(request, "newsletter", 4, 60 * 60 * 1000);
  } catch (error) {
    console.error("NEWSLETTER RATE LIMIT ERROR:", error);
    return response(false, "Newsletter signup is temporarily unavailable.", 503);
  }
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { success: false, message: "Please wait before trying to subscribe again." },
      {
        status: 429,
        headers: {
          "Cache-Control": "no-store",
          "Retry-After": String(rateLimit.retryAfterSeconds),
        },
      }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return response(false, "Invalid signup request.", 400);
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return response(false, "Invalid signup request.", 400);
  }

  const values = body as Record<string, unknown>;
  if (typeof values.website === "string" && values.website.trim()) {
    return response(true, genericMessage);
  }

  const email =
    typeof values.email === "string" ? values.email.trim().toLowerCase() : "";
  if (
    values.consent !== true ||
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    return response(false, "Enter a valid email address and confirm your consent.", 400);
  }

  const appOrigin = getPublicOrigin(request);
  const emailConfigurationError = getSmtpConfigurationError();
  if (!appOrigin || emailConfigurationError) {
    console.error("NEWSLETTER CONFIGURATION ERROR:", {
      missingAppUrl: !appOrigin,
      emailConfigurationError,
    });
    return response(false, "Newsletter confirmation is not configured yet.", 503);
  }

  let subscription: { id: string; status: string };
  let confirmationToken: string;
  let unsubscribeToken: string;
  try {
    const existing = await prisma.newsletterSubscription.findUnique({
      where: { email },
      select: { id: true, status: true },
    });
    if (existing?.status === "CONFIRMED") {
      return response(true, genericMessage);
    }

    confirmationToken = randomBytes(32).toString("base64url");
    unsubscribeToken = randomBytes(32).toString("base64url");
    const now = new Date();
    subscription = await prisma.newsletterSubscription.upsert({
      where: { email },
      create: {
        email,
        status: "PENDING",
        confirmationTokenHash: hashNewsletterToken(confirmationToken),
        confirmationExpiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
        unsubscribeTokenHash: hashNewsletterToken(unsubscribeToken),
      },
      update: {
        status: "PENDING",
        confirmationTokenHash: hashNewsletterToken(confirmationToken),
        confirmationExpiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
        unsubscribeTokenHash: hashNewsletterToken(unsubscribeToken),
        confirmedAt: null,
        unsubscribedAt: null,
      },
      select: { id: true, status: true },
    });
  } catch (error) {
    console.error("NEWSLETTER SUBSCRIPTION DATABASE ERROR:", error);
    return response(false, "Newsletter signup could not be saved.", 500);
  }

  const confirmationUrl = new URL("/newsletter/confirm", appOrigin);
  confirmationUrl.searchParams.set("token", confirmationToken);
  const unsubscribeUrl = new URL("/newsletter/unsubscribe", appOrigin);
  unsubscribeUrl.searchParams.set("token", unsubscribeToken);

  try {
    await sendTransactionalEmail({
      idempotencyKey: `newsletter-confirm-${subscription.id}-${confirmationToken}`,
      to: email,
      subject: "Confirm your E-SERVICE HUB newsletter subscription",
      html: `
        <div style="font-family:Arial,sans-serif;color:#192b46;max-width:620px;margin:auto">
          <h1 style="color:#061b42">E-SERVICE HUB &amp; DIGITAL CYBER</h1>
          <p>Confirm that you want to receive occasional service and company updates by email.</p>
          <p><a href="${confirmationUrl.toString()}" style="display:inline-block;background:#061b42;color:#fff;padding:13px 20px;border-radius:8px;text-decoration:none">Confirm subscription</a></p>
          <p>This confirmation link expires in 24 hours. No updates will be sent until you confirm.</p>
          <p>If you did not request this, you can opt out here: <a href="${unsubscribeUrl.toString()}">unsubscribe</a>.</p>
        </div>
      `,
    });
    return response(true, genericMessage);
  } catch (error) {
    console.error("NEWSLETTER CONFIRMATION EMAIL ERROR:", {
      subscriptionId: subscription.id,
      errorCode: getSmtpFailureCode(error),
    });
    return response(false, "The confirmation email could not be sent. Please try again later.", 503);
  }
}

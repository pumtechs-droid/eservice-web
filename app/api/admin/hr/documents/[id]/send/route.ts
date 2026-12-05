import { NextRequest, NextResponse } from "next/server";

import { getAdminSession } from "@/lib/auth";
import { hasPermission } from "@/lib/authorization";
import { hasUnresolvedEmploymentDocumentFields } from "@/lib/employment-documents";
import {
  getSmtpFailureCode,
  isSmtpFailureDefinitelyRejected,
  sendTransactionalEmail,
} from "@/lib/email";
import { prisma } from "@/lib/prisma";

type RouteContext = { params: Promise<{ id: string }> };

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character] ?? character);
}

function response(success: boolean, message: string, status = 200) {
  return NextResponse.json(
    { success, message },
    { status, headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: NextRequest, context: RouteContext) {
  if (request.headers.get("origin") !== request.nextUrl.origin) {
    return response(false, "Invalid request origin.", 403);
  }

  const session = await getAdminSession();
  if (!session) return response(false, "Authentication required.", 401);

  const admin = await prisma.adminUser.findUnique({
    where: { id: session.id },
    select: { isActive: true, role: true },
  });
  if (!admin?.isActive || !hasPermission(admin.role, "workforce:manage")) {
    return response(false, "You are not authorised to send employee documents.", 403);
  }

  const { id } = await context.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    return response(false, "Invalid employee document identifier.", 400);
  }

  const document = await prisma.employeeDocument.findUnique({
    where: { id },
    select: {
      id: true,
      title: true,
      content: true,
      deliveryStatus: true,
      employee: { select: { fullName: true, email: true } },
    },
  });
  if (!document) return response(false, "Employee document not found.", 404);
  if (!document.employee.email) {
    return response(false, "Add an employee email address before sending this document.", 409);
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(document.employee.email)) {
    return response(false, "The employee email address is invalid.", 409);
  }
  if (hasUnresolvedEmploymentDocumentFields(document.content)) {
    return response(false, "Complete all template placeholders before sending.", 409);
  }

  const claim = await prisma.employeeDocument.updateMany({
    where: { id, deliveryStatus: { in: ["DRAFT", "FAILED"] } },
    data: {
      deliveryStatus: "SENDING",
      recipientEmail: document.employee.email.toLowerCase(),
      attempts: { increment: 1 },
      lastDeliveryError: null,
    },
  });
  if (claim.count !== 1) {
    return response(false, "This document is already sent or its delivery outcome is unresolved.", 409);
  }

  try {
    const delivery = await sendTransactionalEmail({
      idempotencyKey: `employment-document-${document.id}`,
      to: document.employee.email,
      subject: document.title,
      html: `
        <div style="font-family:Arial,sans-serif;color:#172033;max-width:680px;margin:auto">
          <h2 style="color:#061b42">E-SERVICE HUB &amp; DIGITAL CYBER</h2>
          <p>Hello ${escapeHtml(document.employee.fullName)},</p>
          <p>Please review the employment document content below. This message does not create portal access.</p>
          <h3>${escapeHtml(document.title)}</h3>
          <pre style="font:14px/1.6 Arial,sans-serif;white-space:pre-wrap">${escapeHtml(document.content)}</pre>
        </div>
      `,
    });

    await prisma.employeeDocument.update({
      where: { id },
      data: {
        deliveryStatus: "SENT",
        provider: delivery.provider,
        providerMessageId: delivery.messageId,
        sentAt: new Date(),
        lastDeliveryError: null,
      },
    });
    return response(true, "Employee document accepted by SMTP.");
  } catch (error) {
    const rejected = isSmtpFailureDefinitelyRejected(error);
    const errorCode = getSmtpFailureCode(error);
    await prisma.employeeDocument.updateMany({
      where: { id, deliveryStatus: "SENDING" },
      data: {
        deliveryStatus: rejected ? "FAILED" : "UNKNOWN",
        lastDeliveryError: rejected
          ? `SMTP rejected delivery (${errorCode}).`
          : `SMTP outcome is unknown (${errorCode}); automatic retry is disabled.`,
      },
    });
    console.error("HR EMPLOYEE DOCUMENT SMTP ERROR:", {
      documentId: id,
      errorCode,
      outcome: rejected ? "REJECTED" : "UNKNOWN",
    });
    return response(
      false,
      rejected
        ? "SMTP rejected the document. Correct the email or mail settings and retry."
        : "The email result is unknown. Check the recipient mailbox before retrying.",
      rejected ? 502 : 503
    );
  }
}

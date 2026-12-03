
import { NextRequest, NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";
import { getAdminSession } from "@/lib/auth";
import {
  getSmtpFailureCode,
  getSmtpResponseCode,
  getMissingSmtpSettings,
  getSmtpConfigurationError,
  isSmtpFailureDefinitelyRejected,
  sendQuotationEmail,
} from "@/lib/email";
import { notifySuperAdmin } from "@/lib/system-notifications";
import { hasPermission } from "@/lib/authorization";

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

function redirectToQuotation(
  request: NextRequest,
  id: string,
  result: string,
  value = "1"
) {
  return NextResponse.redirect(
    new URL(
      `/admin/finance/quotations/${id}?${result}=${encodeURIComponent(value)}`,
      request.url
    ),
    303
  );
}

export async function POST(
  request: NextRequest,
  context: RouteContext
) {
  const { id } = await context.params;

  try {
    // SECURITY: Verify the request origin.
    const origin = request.headers.get("origin");

    if (!origin || origin !== request.nextUrl.origin) {
      return NextResponse.json(
        { error: "Invalid request origin." },
        { status: 403 }
      );
    }

    // SECURITY: Authenticate the administrator.
    const session = await getAdminSession();

    if (!session) {
      return NextResponse.redirect(
        new URL("/admin/login", request.url),
        303
      );
    }

    // SECURITY: Verify administrator account and permissions.
    const admin = await prisma.adminUser.findUnique({
      where: {
        id: session.id,
      },
      select: {
        id: true,
        fullName: true,
        role: true,
        isActive: true,
      },
    });

    if (!admin || !admin.isActive) {
      return NextResponse.redirect(
        new URL("/admin/login", request.url),
        303
      );
    }

    if (!hasPermission(admin.role, "finance:manage")) {
      return NextResponse.json(
        {
          error: "You are not authorized to send quotations.",
        },
        {
          status: 403,
          headers: {
            "Cache-Control": "no-store",
          },
        }
      );
    }

    // SECURITY: Only existing draft quotations can be sent.
    const quotation = await prisma.serviceQuotation.findUnique({
      where: {
        id,
      },
      include: {
        request: {
          include: {
            customer: true,
          },
        },
      },
    });

    if (!quotation) {
      return NextResponse.json(
        { error: "Quotation not found." },
        { status: 404 }
      );
    }

    if (quotation.status !== "DRAFT") {
      return redirectToQuotation(
        request,
        id,
        "sendError",
        "not-eligible"
      );
    }

    // Do not send expired quotations.
    if (
      quotation.validUntil &&
      quotation.validUntil.getTime() < Date.now()
    ) {
      return redirectToQuotation(
        request,
        id,
        "sendError",
        "expired"
      );
    }

    const customerEmail = quotation.request.customer.email?.trim();
    if (!customerEmail) {
      return redirectToQuotation(request, id, "sendError", "no-email");
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
      return redirectToQuotation(request, id, "sendError", "invalid-email");
    }

    const smtpConfigurationError = getSmtpConfigurationError();
    if (smtpConfigurationError) {
      const missingSettings = getMissingSmtpSettings();
      console.error("QUOTATION_SMTP_CONFIGURATION_ERROR:", {
        quotationId: id,
        missingSettings,
        error: smtpConfigurationError,
      });
      return redirectToQuotation(request, id, "sendError", "smtp-config");
    }

    const reservation = await prisma.serviceQuotation.updateMany({
      where: {
        id,
        status: "DRAFT",
        emailStatus: { in: ["NOT_REQUESTED", "FAILED"] },
        OR: [
          { validUntil: null },
          { validUntil: { gte: new Date() } },
        ],
      },
      data: {
        emailStatus: "SENDING",
        emailProvider: "SMTP",
        emailMessageId: null,
        emailAcceptedAt: null,
        emailError: null,
      },
    });

    if (reservation.count !== 1) {
      return redirectToQuotation(
        request,
        id,
        "sendError",
        "already-processing"
      );
    }

    let delivery: Awaited<ReturnType<typeof sendQuotationEmail>>;
    try {
      delivery = await sendQuotationEmail({
        to: customerEmail,
        customerName: quotation.request.customer.fullName,
        quotationNumber: quotation.quotationNumber,
        amount: `${quotation.currency} ${Number(quotation.amount).toLocaleString("en-KE", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}`,
        validUntil: quotation.validUntil
          ? quotation.validUntil.toLocaleDateString("en-GB")
          : "No expiry date",
        description: quotation.description,
      });
    } catch (emailError) {
      const explicitlyRejected = isSmtpFailureDefinitelyRejected(emailError);
      const state = explicitlyRejected ? "FAILED" : "UNKNOWN";
      const detail = explicitlyRejected
        ? "SMTP explicitly rejected the message; retry is safe."
        : "SMTP outcome is unknown; automatic retry is disabled to prevent duplicate email.";

      console.error("QUOTATION_SMTP_SEND_ERROR:", {
        quotationId: id,
        adminId: admin.id,
        errorCode: getSmtpFailureCode(emailError),
        responseCode: getSmtpResponseCode(emailError),
      });

      await prisma.serviceQuotation.updateMany({
        where: { id, status: "DRAFT", emailStatus: "SENDING" },
        data: { emailStatus: state, emailError: detail },
      });

      return redirectToQuotation(
        request,
        id,
        "sendError",
        explicitlyRejected ? "smtp-rejected" : "smtp-unknown"
      );
    }

    const acceptedAt = new Date();
    let completedCount = 0;
    try {
      completedCount = await prisma.$transaction(async (transaction) => {
        const completed = await transaction.serviceQuotation.updateMany({
          where: { id, status: "DRAFT", emailStatus: "SENDING" },
          data: {
            status: "SENT",
            sentAt: acceptedAt,
            sentById: admin.id,
            sentByName: admin.fullName,
            emailStatus: "ACCEPTED",
            emailProvider: delivery.provider,
            emailMessageId: delivery.messageId,
            emailAcceptedAt: acceptedAt,
            emailError: null,
          },
        });

        if (
          completed.count === 1 &&
          quotation.request.customer.isActive &&
          quotation.request.customer.passwordHash
        ) {
          await transaction.communicationMessage.create({
            data: {
              recipientType: "CUSTOMER",
              recipientId: quotation.request.customer.id,
              subject: `Quotation ${quotation.quotationNumber} accepted by SMTP`,
              body:
                "The SMTP server accepted your quotation email. This does not confirm delivery to your mailbox. You can review your quotation in the customer portal.",
              category: "FINANCE",
              channel: "IN_APP",
              status: "DELIVERED",
              metadata: { href: "/customer/dashboard" },
            },
          });
        }

        return completed.count;
      });
    } catch (persistenceError) {
      console.error("QUOTATION_SMTP_ACCEPTED_COMMIT_ERROR:", {
        quotationId: id,
        adminId: admin.id,
        errorCode:
          typeof persistenceError === "object" &&
          persistenceError !== null &&
          "code" in persistenceError
            ? String(persistenceError.code)
            : "UNKNOWN",
      });
      await prisma.serviceQuotation.updateMany({
        where: { id, status: "DRAFT", emailStatus: "SENDING" },
        data: {
          emailStatus: "UNKNOWN",
          emailProvider: "SMTP",
          emailMessageId: delivery.messageId,
          emailAcceptedAt: acceptedAt,
          emailError:
            "SMTP accepted the message, but local completion needs reconciliation. Automatic retry is disabled.",
        },
      });
      return redirectToQuotation(
        request,
        id,
        "sendError",
        "smtp-accepted-status-pending"
      );
    }

    if (completedCount !== 1) {
      console.error("QUOTATION_SMTP_ACCEPTED_STATUS_UPDATE_FAILED:", {
        quotationId: id,
        adminId: admin.id,
        messageId: delivery.messageId,
      });
      await prisma.serviceQuotation.updateMany({
        where: { id, status: "DRAFT", emailStatus: "SENDING" },
        data: {
          emailStatus: "UNKNOWN",
          emailProvider: "SMTP",
          emailMessageId: delivery.messageId,
          emailAcceptedAt: acceptedAt,
          emailError:
            "SMTP accepted the message, but the quotation could not be completed. Automatic retry is disabled.",
        },
      });
      return redirectToQuotation(
        request,
        id,
        "sendError",
        "smtp-accepted-status-pending"
      );
    }

    await notifySuperAdmin({
      eventType: "QUOTATION_SENT",
      subject: "Service quotation accepted by SMTP",
      details: {
        Quotation: quotation.quotationNumber,
        Request: quotation.request.reference,
        Customer: quotation.request.customer.fullName,
        Amount: `${quotation.currency} ${Number(quotation.amount).toFixed(2)}`,
        Administrator: admin.fullName,
      },
    });

    return redirectToQuotation(
      request,
      id,
      "sent"
    );
  } catch (error) {
    console.error("SEND_QUOTATION_ERROR:", {
      quotationId: id,
      errorCode:
        typeof error === "object" && error !== null && "code" in error
          ? String(error.code)
          : "UNKNOWN",
    });

    return NextResponse.json(
      {
        error: "Quotation sending failed.",
      },
      {
        status: 500,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  }
}

import "server-only";

import { after } from "next/server";
import { dispatchEventRecipients, retryPendingRecipientEmails } from "@/lib/notification-dispatcher";

import { prisma } from "@/lib/prisma";
import {
  getSmtpFailureCode,
  getSmtpResponseCode,
  isSmtpFailureDefinitelyRejected,
  sendAdminNotificationEmail,
} from "@/lib/email";

type NotificationDetails = Record<
  string,
  string | number | boolean | null
>;

type AdminSystemEventType =
  | "ADMIN_LOGIN_FAILED"
  | "ADMIN_LOGIN_SUCCEEDED"
  | "ADMIN_LOGOUT"
  | "ADMIN_PASSWORD_CHANGED"
  | "ADMIN_PASSWORD_RESET_COMPLETED"
  | "ADMIN_PASSWORD_RESET_REQUESTED"
  | "CMS_CONTENT_CREATED"
  | "CMS_CONTENT_UPDATED"
  | "CMS_CONTENT_DELETED"
  | "CUSTOMER_ACCOUNT_CREATED"
  | "CUSTOMER_CONTACT_UPDATED"
  | "CUSTOMER_LOGIN_FAILED"
  | "CUSTOMER_LOGIN_SUCCEEDED"
  | "CUSTOMER_LOGOUT"
  | "CUSTOMER_PASSWORD_CHANGED"
  | "MANUAL_PAYMENT_SUBMITTED"
  | "MPESA_PAYMENT_INITIATED"
  | "MPESA_PAYMENT_CONFIRMED"
  | "MPESA_PAYMENT_FAILED"
  | "PERSONNEL_ACCOUNT_CREATED"
  | "PERSONNEL_ACCOUNT_UPDATED"
  | "EMPLOYEE_REGISTERED"
  | "STAFF_TASK_ASSIGNED"
  | "STAFF_TASK_COMPLETED"
  | "ATTENDANCE_RECORDED"
  | "PERFORMANCE_REVIEW_CREATED"
  | "LEAVE_REQUEST_REVIEWED"
  | "QUOTATION_CREATED"
  | "QUOTATION_UPDATED"
  | "QUOTATION_SENT"
  | "REQUEST_STATUS_CHANGED"
  | "REQUEST_INTERNAL_NOTE_ADDED"
  | "SERVICE_REQUEST_SUBMITTED";

export type AdminSystemEvent = {
  eventType: AdminSystemEventType;
  subject: string;
  details: NotificationDetails;
  dedupeKey?: string;
};

const STALE_LOCK_AGE_MS = 10 * 60 * 1000;
const MAX_RETRY_DELAY_MINUTES = 6 * 60;
const hrNotificationEvents = new Set([
  "EMPLOYEE_REGISTERED",
  "STAFF_TASK_ASSIGNED",
  "STAFF_TASK_COMPLETED",
  "ATTENDANCE_RECORDED",
  "PERFORMANCE_REVIEW_CREATED",
  "LEAVE_REQUEST_REVIEWED",
]);

function getErrorCode(error: unknown) {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string"
  ) {
    return error.code;
  }
  return "UNKNOWN_ERROR";
}

function sanitizeDetails(details: NotificationDetails) {
  const safeDetails: NotificationDetails = {};

  for (const [key, value] of Object.entries(details)) {
    if (/password|token|secret|authorization|payload/i.test(key)) {
      continue;
    }

    safeDetails[key.slice(0, 100)] =
      typeof value === "string" ? value.slice(0, 500) : value;
  }

  return safeDetails;
}

function getEmailDetails(details: unknown): Record<string, string> {
  if (
    typeof details !== "object" ||
    details === null ||
    Array.isArray(details)
  ) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(details).map(([key, value]) => [
      key,
      typeof value === "string" ? value : String(value),
    ])
  );
}

function getAdminNotificationDestination(eventType: AdminSystemEventType) {
  if (eventType.startsWith("SERVICE_REQUEST") || eventType.startsWith("REQUEST_")) {
    return { category: "REQUEST", href: "/admin/requests" };
  }
  if (eventType.startsWith("QUOTATION_")) {
    return { category: "FINANCE", href: "/admin/finance/quotations" };
  }
  if (eventType.startsWith("MANUAL_PAYMENT") || eventType.startsWith("MPESA_")) {
    return { category: "FINANCE", href: "/admin/finance" };
  }
  if (hrNotificationEvents.has(eventType)) {
    return { category: "HR", href: "/admin/hr" };
  }
  if (eventType.startsWith("PERSONNEL_ACCOUNT_")) {
    return { category: "STAFF", href: "/admin/staff" };
  }
  if (eventType.startsWith("CMS_")) {
    return { category: "CMS", href: "/admin/cms" };
  }
  if (eventType.startsWith("CUSTOMER_")) {
    return { category: "CUSTOMER", href: "/admin/customers" };
  }
  return { category: "SECURITY", href: "/admin/settings" };
}

async function dispatchNotification(id: string) {
  const now = new Date();
  const claim = await prisma.systemNotification.updateMany({
    where: {
      id,
      status: "PENDING",
      availableAt: { lte: now },
    },
    data: {
      status: "PROCESSING",
      lockedAt: now,
      attempts: { increment: 1 },
    },
  });

  if (claim.count !== 1) {
    return false;
  }

  const notification = await prisma.systemNotification.findUnique({
    where: { id },
  });

  if (!notification) {
    console.error("SUPER_ADMIN_NOTIFICATION_MISSING_AFTER_CLAIM:", id);
    return false;
  }

  const superAdmin = await prisma.adminUser.findFirst({
    where: { role: "SUPER_ADMIN", isActive: true },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { email: true },
  });

  if (!superAdmin) {
    await prisma.systemNotification.update({
      where: { id },
      data: {
        status: "PENDING",
        availableAt: new Date(Date.now() + MAX_RETRY_DELAY_MINUTES * 60_000),
        lockedAt: null,
        lastError: "No active Super Admin account is configured.",
      },
    });
    console.error("SUPER_ADMIN_NOTIFICATION_RECIPIENT_MISSING:", id);
    return false;
  }

  try {
    await sendAdminNotificationEmail({
      id: notification.id,
      to: superAdmin.email,
      eventType: notification.eventType,
      subject: notification.subject,
      details: getEmailDetails(notification.details),
      occurredAt: notification.createdAt,
      occurrences: notification.occurrences,
    });

    await prisma.systemNotification.update({
      where: { id },
      data: {
        status: "ACCEPTED",
        sentAt: new Date(),
        lockedAt: null,
        lastError: null,
      },
    });

    return true;
  } catch (error) {
    const explicitlyRejected = isSmtpFailureDefinitelyRejected(error);
    const state = explicitlyRejected ? "PENDING" : "UNKNOWN";
    const message = explicitlyRejected
      ? `SMTP rejected the message (${getSmtpFailureCode(error)}).`
      : `SMTP outcome is unknown (${getSmtpFailureCode(error)}); automatic retry is disabled.`;
    const delayMinutes = Math.min(
      2 ** Math.min(Math.max(notification.attempts, 1) - 1, 8),
      MAX_RETRY_DELAY_MINUTES
    );

    try {
      await prisma.systemNotification.update({
        where: { id },
        data: {
          status: state,
          ...(explicitlyRejected
            ? { availableAt: new Date(Date.now() + delayMinutes * 60_000) }
            : {}),
          lockedAt: null,
          lastError: message.slice(0, 500),
        },
      });
    } catch (updateError) {
      console.error(
        "SUPER_ADMIN_NOTIFICATION_RETRY_SCHEDULE_ERROR:",
        { notificationId: id, errorCode: getErrorCode(updateError) }
      );
    }

    console.error("SUPER_ADMIN_NOTIFICATION_DELIVERY_ERROR:", {
      notificationId: id,
      errorCode: getSmtpFailureCode(error),
      responseCode: getSmtpResponseCode(error),
    });

    return false;
  }
}

export async function notifySuperAdmin(event: AdminSystemEvent) {
  const details = sanitizeDetails(event.details);
  let notificationId: string;

  try {
    notificationId = await prisma.$transaction(async (transaction) => {
      const notification = event.dedupeKey
        ? await transaction.systemNotification.upsert({
            where: { dedupeKey: event.dedupeKey },
            create: {
              eventType: event.eventType,
              subject: event.subject.slice(0, 200),
              details,
              dedupeKey: event.dedupeKey,
            },
            update: {
              occurrences: { increment: 1 },
            },
            select: { id: true, occurrences: true },
          })
        : await transaction.systemNotification.create({
            data: {
              eventType: event.eventType,
              subject: event.subject.slice(0, 200),
              details,
            },
            select: { id: true, occurrences: true },
          });
      const destination = getAdminNotificationDestination(event.eventType);
      const eventLabel = event.eventType.toLowerCase().replaceAll("_", " ");
      const superAdmin = await transaction.adminUser.findFirst({
        where: { role: "SUPER_ADMIN", isActive: true },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: { id: true, email: true },
      });

      if (superAdmin) {
        await transaction.communicationMessage.upsert({
          where: { sourceSystemNotificationId: notification.id },
          create: {
            recipientType: "ADMIN",
            recipientId: superAdmin.id,
            recipientEmail: superAdmin.email.toLowerCase(),
            subject: event.subject.slice(0, 200),
            body:
              notification.occurrences > 1
                ? `This notification represents ${notification.occurrences} similar ${eventLabel} events. Review them in the admin portal.`
                : `A ${eventLabel} event was recorded. Review it in the admin portal.`,
            category: destination.category,
            channel: "IN_APP",
            status: "DELIVERED",
            sourceSystemNotificationId: notification.id,
            metadata: { href: destination.href },
          },
          update: {
            recipientId: superAdmin.id,
            recipientEmail: superAdmin.email.toLowerCase(),
            subject: event.subject.slice(0, 200),
            body:
              notification.occurrences > 1
                ? `This notification represents ${notification.occurrences} similar ${eventLabel} events. Review them in the admin portal.`
                : `A ${eventLabel} event was recorded. Review it in the admin portal.`,
            category: destination.category,
            readAt: null,
            createdAt: new Date(),
            metadata: { href: destination.href },
          },
        });
      }

      return notification.id;
    });
  } catch (error) {
    console.error("SUPER_ADMIN_NOTIFICATION_QUEUE_ERROR:", {
      eventType: event.eventType,
      errorCode: getErrorCode(error),
    });
    return;
  }

  after(async () => {
    try {
      await dispatchNotification(notificationId);
      await dispatchEventRecipients(notificationId, {
        eventType: event.eventType,
        subject: event.subject,
        details,
      });
    } catch (error) {
      console.error("SUPER_ADMIN_NOTIFICATION_DISPATCH_ERROR:", {
        notificationId,
        errorCode: getErrorCode(error),
      });
    }
  });
}

export async function retryPendingAdminNotifications() {
  const now = new Date();
  const staleLockBefore = new Date(now.getTime() - STALE_LOCK_AGE_MS);

  await prisma.systemNotification.updateMany({
    where: {
      status: "PROCESSING",
      lockedAt: { lt: staleLockBefore },
    },
    data: {
      status: "UNKNOWN",
      lockedAt: null,
      lastError:
        "SMTP outcome is unknown after an interrupted send; automatic retry is disabled.",
    },
  });

  const pending = await prisma.systemNotification.findMany({
    where: {
      status: "PENDING",
      availableAt: { lte: now },
    },
    orderBy: { createdAt: "asc" },
    take: 25,
    select: { id: true },
  });

  let processed = 0;
  for (const notification of pending) {
    if (await dispatchNotification(notification.id)) {
      processed += 1;
    }
  }

  const recipientEmailsProcessed = await retryPendingRecipientEmails();
  return processed + recipientEmailsProcessed;
}



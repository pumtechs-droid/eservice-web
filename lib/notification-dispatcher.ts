import "server-only";

import { prisma } from "@/lib/prisma";
import {
  getSmtpFailureCode,
  isSmtpFailureDefinitelyRejected,
  isTransactionalEmailConfigured,
  sendTransactionalEmail,
} from "@/lib/email";

type EventInput = {
  eventType: string;
  subject: string;
  details: Record<string, string | number | boolean | null>;
};

type Recipient = {
  type: "ADMIN" | "STAFF" | "CUSTOMER";
  id?: string | null;
  email?: string | null;
  name: string;
  href: string;
};

const hrEventTypes = new Set([
  "EMPLOYEE_REGISTERED",
  "PERSONNEL_ACCOUNT_CREATED",
  "PERSONNEL_ACCOUNT_UPDATED",
  "STAFF_TASK_ASSIGNED",
  "STAFF_TASK_COMPLETED",
  "ATTENDANCE_RECORDED",
  "PERFORMANCE_REVIEW_CREATED",
  "LEAVE_REQUEST_REVIEWED",
]);
const financeEventTypes = new Set([
  "QUOTATION_CREATED",
  "QUOTATION_UPDATED",
  "QUOTATION_SENT",
  "MANUAL_PAYMENT_SUBMITTED",
  "MPESA_PAYMENT_INITIATED",
  "MPESA_PAYMENT_CONFIRMED",
  "MPESA_PAYMENT_FAILED",
]);
const operationalAdminEventTypes = new Set([
  ...hrEventTypes,
  ...financeEventTypes,
  "CMS_CONTENT_CREATED",
  "CMS_CONTENT_UPDATED",
  "CMS_CONTENT_DELETED",
  "CUSTOMER_ACCOUNT_CREATED",
  "CUSTOMER_CONTACT_UPDATED",
  "REQUEST_STATUS_CHANGED",
  "REQUEST_INTERNAL_NOTE_ADDED",
  "SERVICE_REQUEST_SUBMITTED",
]);
const employeeRecipientEventTypes = new Set([
  "EMPLOYEE_REGISTERED",
  "STAFF_TASK_ASSIGNED",
  "ATTENDANCE_RECORDED",
  "PERFORMANCE_REVIEW_CREATED",
  "LEAVE_REQUEST_REVIEWED",
]);

function value(details: EventInput["details"], ...keys: string[]) {
  for (const key of keys) {
    const found = Object.entries(details).find(
      ([name]) => name.toLowerCase() === key.toLowerCase()
    )?.[1];

    if (found !== undefined && found !== null && String(found).trim()) {
      return String(found).trim();
    }
  }
  return null;
}

function escapeHtml(input: string) {
  return input.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character] ?? character);
}

function destination(eventType: string) {
  if (eventType.startsWith("SERVICE_REQUEST") || eventType.startsWith("REQUEST_")) {
    return { category: "REQUEST", href: "/admin/requests" };
  }
  if (eventType.startsWith("QUOTATION_")) {
    return { category: "FINANCE", href: "/admin/finance/quotations" };
  }
  if (
    eventType.includes("PAYMENT") ||
    eventType.startsWith("MPESA_") ||
    eventType.startsWith("MANUAL_PAYMENT")
  ) {
    return { category: "FINANCE", href: "/admin/finance" };
  }
  if (hrEventTypes.has(eventType) && !eventType.startsWith("PERSONNEL_")) {
    return { category: "HR", href: "/admin/hr" };
  }
  if (eventType.startsWith("PERSONNEL_")) {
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

function isHrEvent(eventType: string) {
  return hrEventTypes.has(eventType);
}

function isFinanceEvent(eventType: string) {
  return financeEventTypes.has(eventType);
}

function isOperationalEvent(eventType: string) {
  return operationalAdminEventTypes.has(eventType);
}

function departmentMatches(name: string, kind: "HR" | "FINANCE") {
  const normalized = name.toLowerCase();

  return kind === "HR"
    ? /\bhr\b|human resources|people and culture|personnel|human resource/.test(normalized)
    : /\bfinance\b|accounts|accounting|payments|treasury/.test(normalized);
}

function addRecipient(
  recipients: Recipient[],
  recipient: Recipient
) {
  if (!recipient.id && !recipient.email) return;

  const identity = recipient.id
    ? `${recipient.type}:id:${recipient.id}`
    : `${recipient.type}:email:${recipient.email!.toLowerCase()}`;

  if (!recipients.some((item) => {
    const existing = item.id
      ? `${item.type}:id:${item.id}`
      : `${item.type}:email:${item.email?.toLowerCase()}`;
    return existing === identity;
  })) {
    recipients.push(recipient);
  }
}

async function addDepartmentStaff(
  recipients: Recipient[],
  kind: "HR" | "FINANCE"
) {
  const employees = await prisma.employee.findMany({
    where: {
      employmentStatus: "ACTIVE",
      approvalStatus: "APPROVED",
      department: { isActive: true },
      adminUser: { is: { isActive: true } },
    },
    select: {
      id: true,
      fullName: true,
      email: true,
      department: { select: { name: true } },
      adminUser: {
        select: {
          id: true,
          fullName: true,
          email: true,
          isActive: true,
          role: true,
        },
      },
    },
  });

  for (const employee of employees) {
    if (!departmentMatches(employee.department.name, kind)) continue;

    const account = employee.adminUser;
    if (!account || !account.isActive) continue;

    const staffPortalRole =
      account.role === "STAFF" || account.role === "SUPERVISOR";
    if (!staffPortalRole && !["SUPER_ADMIN", "ADMIN", "MANAGER", "ACCOUNTANT"].includes(account.role)) {
      continue;
    }

    addRecipient(recipients, {
      type: staffPortalRole ? "STAFF" : "ADMIN",
      id: account.id,
      email: account.email,
      name: account.fullName,
      href: staffPortalRole
        ? "/staff/dashboard"
        : kind === "HR"
          ? "/admin/hr"
          : "/admin/finance",
    });
  }
}

async function addRequestDepartmentStaff(
  recipients: Recipient[],
  departmentName: string
) {
  const employees = await prisma.employee.findMany({
    where: {
      employmentStatus: "ACTIVE",
      approvalStatus: "APPROVED",
      department: {
        isActive: true,
        name: { equals: departmentName, mode: "insensitive" },
      },
      adminUser: { is: { isActive: true, role: { in: ["STAFF", "SUPERVISOR"] } } },
    },
    select: {
      adminUser: {
        select: {
          id: true,
          fullName: true,
          email: true,
          isActive: true,
        },
      },
    },
  });

  for (const employee of employees) {
    const account = employee.adminUser;
    if (!account?.isActive) continue;

    addRecipient(recipients, {
      type: "STAFF",
      id: account.id,
      email: account.email,
      name: account.fullName,
      href: "/staff/dashboard",
    });
  }
}

async function resolveRecipients(event: EventInput): Promise<Recipient[]> {
  const recipients: Recipient[] = [];
  const details = event.details;
  const eventType = event.eventType;
  const target = destination(eventType);

  // The primary Super Admin receives the legacy delivery; other administrators
  // receive per-recipient deliveries.
  if (isOperationalEvent(eventType)) {
    const admins = await prisma.adminUser.findMany({
      where: {
        isActive: true,
        role: { in: ["SUPER_ADMIN", "ADMIN", "MANAGER"] },
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true, fullName: true, email: true, role: true },
    });
    const primarySuperAdminId = admins.find(
      (admin) => admin.role === "SUPER_ADMIN"
    )?.id;

    for (const admin of admins) {
      if (admin.id === primarySuperAdminId) continue;

      addRecipient(recipients, {
        type: "ADMIN",
        id: admin.id,
        email: admin.email,
        name: admin.fullName,
        href: target.href,
      });
    }
  }

  // HR receives employee, personnel and HR events.
  if (isHrEvent(eventType)) {
    await addDepartmentStaff(recipients, "HR");
  }

  // Finance receives quotation, payment and finance events.
  if (isFinanceEvent(eventType)) {
    await addDepartmentStaff(recipients, "FINANCE");
  }

  // Customer account events: resolve only an existing active account.
  const customerEmail = value(details, "Email", "Customer email");
  const customerAccountEvents = [
    "CUSTOMER_ACCOUNT_CREATED",
    "CUSTOMER_LOGIN_SUCCEEDED",
    "CUSTOMER_PASSWORD_CHANGED",
    "CUSTOMER_LOGOUT",
  ];

  if (customerEmail && customerAccountEvents.includes(eventType)) {
    const customer = await prisma.customer.findFirst({
      where: {
        email: { equals: customerEmail, mode: "insensitive" },
        isActive: true,
      },
      select: { id: true, fullName: true, email: true },
    });

    if (customer) {
      addRecipient(recipients, {
        type: "CUSTOMER",
        id: customer.id,
        email: customer.email,
        name: customer.fullName,
        href: "/customer/dashboard",
      });
    }
  }

  // Request and payment events are routed to the customer who owns the request.
  // Internal notes are deliberately excluded from customer notifications.
  const requestReference = value(details, "Reference", "Request");
  const customerRequestEvents = [
    "SERVICE_REQUEST_SUBMITTED",
    "REQUEST_STATUS_CHANGED",
    "MPESA_PAYMENT_INITIATED",
    "MPESA_PAYMENT_CONFIRMED",
    "MPESA_PAYMENT_FAILED",
    "MANUAL_PAYMENT_SUBMITTED",
  ];

  if (requestReference && customerRequestEvents.includes(eventType)) {
    const request = await prisma.serviceRequest.findUnique({
      where: { reference: requestReference },
      select: {
        customer: {
          select: {
            id: true,
            fullName: true,
            email: true,
            isActive: true,
          },
        },
      },
    });

    if (request?.customer?.isActive) {
      addRecipient(recipients, {
        type: "CUSTOMER",
        id: request.customer.id,
        email: request.customer.email,
        name: request.customer.fullName,
        href: "/customer/dashboard",
      });
    }
  }

  // Route newly submitted requests to the responsible department.
  const requestDepartment = value(details, "Department");
  if (eventType === "SERVICE_REQUEST_SUBMITTED" && requestDepartment) {
    await addRequestDepartmentStaff(recipients, requestDepartment);
  }

  // Notify approved employees through their active linked portal account.
  if (employeeRecipientEventTypes.has(eventType)) {
    const employeeId = value(details, "employeeId");
    const staffId = value(details, "staffId");
    const employeeName = value(details, "employeeName", "Employee");

    if (employeeId || staffId || employeeName) {
      const employee = await prisma.employee.findFirst({
        where: {
          ...(employeeId ? { id: employeeId } : {}),
          ...(!employeeId && staffId ? { staffId } : {}),
          ...(!employeeId && !staffId && employeeName
            ? {
                fullName: {
                  equals: employeeName,
                  mode: "insensitive" as const,
                },
              }
            : {}),
          approvalStatus: "APPROVED",
          employmentStatus: "ACTIVE",
        },
        select: {
          adminUser: {
            select: {
              id: true,
              email: true,
              fullName: true,
              isActive: true,
              role: true,
            },
          },
        },
      });

      const account = employee?.adminUser;
      if (
        account?.isActive &&
        (account.role === "STAFF" || account.role === "SUPERVISOR")
      ) {
        addRecipient(recipients, {
          type: "STAFF",
          id: account.id,
          email: account.email,
          name: account.fullName,
          href: "/staff/dashboard",
        });
      }
    }
  }

  if (eventType === "STAFF_TASK_COMPLETED") {
    const taskCreatorId = value(details, "taskCreatorId");
    if (taskCreatorId) {
      const taskCreator = await prisma.adminUser.findFirst({
        where: { id: taskCreatorId, isActive: true },
        select: { id: true, email: true, fullName: true, role: true },
      });

      if (taskCreator) {
        const staffPortalRole =
          taskCreator.role === "STAFF" || taskCreator.role === "SUPERVISOR";
        addRecipient(recipients, {
          type: staffPortalRole ? "STAFF" : "ADMIN",
          id: taskCreator.id,
          email: taskCreator.email,
          name: taskCreator.fullName,
          href: staffPortalRole ? "/staff/dashboard" : "/admin/hr",
        });
      }
    }
  }

  // Personnel account events: notify the account holder.
  if (
    eventType === "PERSONNEL_ACCOUNT_CREATED" ||
    eventType === "PERSONNEL_ACCOUNT_UPDATED"
  ) {
    const email = value(details, "Email");

    if (email) {
      const account = await prisma.adminUser.findFirst({
        where: {
          email: { equals: email, mode: "insensitive" },
          isActive: true,
        },
        select: {
          id: true,
          fullName: true,
          email: true,
          role: true,
        },
      });

      if (account) {
        addRecipient(recipients, {
          type: account.role === "STAFF" || account.role === "SUPERVISOR"
            ? "STAFF"
            : "ADMIN",
          id: account.id,
          email: account.email,
          name: account.fullName,
          href: account.role === "STAFF" || account.role === "SUPERVISOR"
            ? "/staff/dashboard"
            : "/admin/dashboard",
        });
      }
    }
  }

  return recipients;
}

async function createRecipientDelivery(
  notificationId: string,
  event: EventInput,
  recipient: Recipient,
  channel: "IN_APP" | "EMAIL"
) {
  const identity = recipient.id ?? recipient.email?.toLowerCase();
  if (!identity) return;

  const idempotencyKey =
    `${notificationId}:${channel}:${recipient.type}:${identity}`;
  const target = destination(event.eventType);

  try {
    if (channel === "IN_APP") {
      // A portal inbox requires a real account ID. Do not create orphaned
      // staff messages for employees who have no linked login account.
      if (!recipient.id) return;

      await prisma.$transaction(async (tx) => {
        await tx.notificationDelivery.create({
          data: {
            systemNotificationId: notificationId,
            idempotencyKey,
            recipientType: recipient.type,
            recipientId: recipient.id,
            recipientEmail: recipient.email?.toLowerCase() ?? null,
            channel,
            status: "DELIVERED",
            acceptedAt: new Date(),
          },
        });

        await tx.communicationMessage.create({
          data: {
            recipientType: recipient.type,
            recipientId: recipient.id,
            recipientEmail: recipient.email?.toLowerCase() ?? null,
            subject: event.subject.slice(0, 200),
            body: `${event.subject}. Please open your portal to review this update.`,
            category: recipient.type === "CUSTOMER"
              ? "ACCOUNT"
              : target.category,
            channel: "IN_APP",
            status: "DELIVERED",
            metadata: {
              href: recipient.href,
              eventType: event.eventType,
              notificationId,
            },
          },
        });
      });
      return;
    }

    if (!recipient.email) return;

    await prisma.notificationDelivery.upsert({
      where: { idempotencyKey },
      create: {
        systemNotificationId: notificationId,
        idempotencyKey,
        recipientType: recipient.type,
        recipientId: recipient.id ?? null,
        recipientEmail: recipient.email.toLowerCase(),
        channel,
        status: "PENDING",
      },
      update: {},
    });

    await dispatchEmailDelivery(idempotencyKey, event, recipient);
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    ) {
      return;
    }

    console.error("RECIPIENT_DELIVERY_CREATE_ERROR:", {
      eventType: event.eventType,
      recipientType: recipient.type,
      errorCode: getSmtpFailureCode(error),
    });
  }
}

async function dispatchEmailDelivery(
  idempotencyKey: string,
  event: EventInput,
  recipient: Recipient
) {
  const now = new Date();

  const claim = await prisma.notificationDelivery.updateMany({
    where: {
      idempotencyKey,
      channel: "EMAIL",
      status: "PENDING",
      availableAt: { lte: now },
    },
    data: {
      status: "PROCESSING",
      lockedAt: now,
      attempts: { increment: 1 },
    },
  });

  if (claim.count !== 1) return false;

  const delivery = await prisma.notificationDelivery.findUnique({
    where: { idempotencyKey },
  });

  if (!delivery || !recipient.email) return false;

  try {
    const details = Object.entries(event.details)
      .map(([key, item]) =>
        `<p><strong>${escapeHtml(key)}:</strong> ${escapeHtml(String(item ?? ""))}</p>`
      )
      .join("");

    const result = await sendTransactionalEmail({
      idempotencyKey,
      to: recipient.email,
      subject: event.subject,
      html: `
        <div style="font-family:Arial,sans-serif;color:#172033;max-width:640px;margin:auto">
          <h2 style="color:#061b42">E-SERVICE HUB &amp; DIGITAL CYBER</h2>
          <p>Hello ${escapeHtml(recipient.name)},</p>
          <h3>${escapeHtml(event.subject)}</h3>
          ${details}
          <p>Please sign in to your portal to review this notification.</p>
          <p style="color:#64748b">Quality. Commitment. Excellence.</p>
        </div>
      `,
    });

    await prisma.notificationDelivery.update({
      where: { idempotencyKey },
      data: {
        status: "ACCEPTED",
        provider: result.provider,
        messageId: result.messageId,
        acceptedAt: new Date(),
        lockedAt: null,
        lastError: null,
      },
    });

    return true;
  } catch (error) {
    const rejected = isSmtpFailureDefinitelyRejected(error);
    const delayMinutes = Math.min(
      2 ** Math.min(delivery.attempts, 8),
      360
    );

    await prisma.notificationDelivery.update({
      where: { idempotencyKey },
      data: {
        status: rejected ? "PENDING" : "UNKNOWN",
        ...(rejected
          ? { availableAt: new Date(Date.now() + delayMinutes * 60_000) }
          : {}),
        lockedAt: null,
        lastError: rejected
          ? `SMTP rejected delivery (${getSmtpFailureCode(error)}).`
          : `SMTP outcome unknown (${getSmtpFailureCode(error)}); automatic retry disabled.`,
      },
    });

    return false;
  }
}

export async function dispatchEventRecipients(
  notificationId: string,
  event: EventInput
) {
  const recipients = await resolveRecipients(event);

  for (const recipient of recipients) {
    await createRecipientDelivery(
      notificationId,
      event,
      recipient,
      "IN_APP"
    );

    if (recipient.email && isTransactionalEmailConfigured()) {
      await createRecipientDelivery(
        notificationId,
        event,
        recipient,
        "EMAIL"
      );
    }
  }

  return recipients.length;
}

export async function retryPendingRecipientEmails() {
  const now = new Date();
  const staleBefore = new Date(now.getTime() - 10 * 60_000);

  await prisma.notificationDelivery.updateMany({
    where: {
      channel: "EMAIL",
      status: "PROCESSING",
      lockedAt: { lt: staleBefore },
    },
    data: {
      status: "UNKNOWN",
      lockedAt: null,
      lastError:
        "SMTP outcome unknown after interrupted send; automatic retry disabled.",
    },
  });

  const pending = await prisma.notificationDelivery.findMany({
    where: {
      channel: "EMAIL",
      status: "PENDING",
      availableAt: { lte: now },
    },
    orderBy: { createdAt: "asc" },
    take: 50,
  });

  let processed = 0;

  for (const delivery of pending) {
    const notification = await prisma.systemNotification.findUnique({
      where: { id: delivery.systemNotificationId ?? "" },
    });

    if (!notification || !delivery.recipientEmail) continue;

    let name = delivery.recipientEmail;
    let href = "/";

    if (delivery.recipientId && delivery.recipientType === "CUSTOMER") {
      const customer = await prisma.customer.findUnique({
        where: { id: delivery.recipientId },
        select: { fullName: true },
      });
      if (customer) name = customer.fullName;
      href = "/customer/dashboard";
    } else if (delivery.recipientId && delivery.recipientType === "STAFF") {
      const account = await prisma.adminUser.findUnique({
        where: { id: delivery.recipientId },
        select: { fullName: true },
      });
      if (account) name = account.fullName;
      href = "/staff/dashboard";
    } else if (delivery.recipientId && delivery.recipientType === "ADMIN") {
      const account = await prisma.adminUser.findUnique({
        where: { id: delivery.recipientId },
        select: { fullName: true },
      });
      if (account) name = account.fullName;
      href = destination(notification.eventType).href;
    }

    const recipient: Recipient = {
      type: delivery.recipientType as Recipient["type"],
      id: delivery.recipientId,
      email: delivery.recipientEmail,
      name,
      href,
    };

    const event: EventInput = {
      eventType: notification.eventType,
      subject: notification.subject,
      details:
        typeof notification.details === "object" &&
        notification.details !== null
          ? notification.details as EventInput["details"]
          : {},
    };

    if (
      await dispatchEmailDelivery(
        delivery.idempotencyKey,
        event,
        recipient
      )
    ) {
      processed += 1;
    }
  }

  return processed;
}

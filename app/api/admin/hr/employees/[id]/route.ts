import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@/app/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { getAdminSession } from "@/lib/auth";
import { hasPermission } from "@/lib/authorization";
import { isValidEmployeePhotoReference } from "@/lib/employee-photo";

type RouteContext = { params: Promise<{ id: string }> };

const employmentTypes = [
  "FULL_TIME",
  "PART_TIME",
  "CONTRACT",
  "INTERN",
  "TEMPORARY",
] as const;
const employmentStatuses = ["ACTIVE", "ON_LEAVE", "SUSPENDED", "INACTIVE"] as const;

function respond(message: string, status: number, success = false) {
  return NextResponse.json(
    { success, message },
    { status, headers: { "Cache-Control": "no-store" } }
  );
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== request.nextUrl.origin) {
    return respond("Invalid request origin.", 403);
  }

  const session = await getAdminSession();
  if (!session) return respond("Authentication required.", 401);

  const admin = await prisma.adminUser.findUnique({
    where: { id: session.id },
    select: { id: true, role: true, isActive: true },
  });
  if (!admin?.isActive || !hasPermission(admin.role, "workforce:manage")) {
    return respond("You are not authorised to manage employee records.", 403);
  }

  const { id } = await context.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    return respond("Invalid employee identifier.", 400);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return respond("Invalid JSON request.", 400);
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return respond("Invalid employee information.", 400);
  }

  const data = body as Record<string, unknown>;
  const allowedFields = [
    "fullName", "email", "phone", "alternatePhone", "photoUrl",
    "jobTitle", "departmentId", "managerId", "employmentType",
    "employmentStatus", "joiningDate", "notes", "approvalAction",
  ];
  if (Object.keys(data).some((field) => !allowedFields.includes(field))) {
    return respond("Unsupported employee fields were submitted.", 400);
  }

  const employee = await prisma.employee.findUnique({
    where: { id },
    select: {
      id: true,
      fullName: true,
      email: true,
      phone: true,
      alternatePhone: true,
      photoUrl: true,
      jobTitle: true,
      departmentId: true,
      managerId: true,
      employmentType: true,
      employmentStatus: true,
      joiningDate: true,
      notes: true,
      approvalStatus: true,
      adminUserId: true,
    },
  });
  if (!employee) return respond("Employee record not found.", 404);

  const approvalAction = data.approvalAction;
  if (approvalAction !== undefined) {
    if (approvalAction !== "APPROVE" && approvalAction !== "REJECT") {
      return respond("Invalid approval action.", 400);
    }
    if (employee.approvalStatus !== "PENDING") {
      return respond("This employee record is no longer pending approval.", 409);
    }

    const approval = approvalAction === "APPROVE" ? "APPROVED" : "REJECTED";
    const approvedAt = new Date();
    const changed = await prisma.$transaction(async (tx) => {
      const result = await tx.employee.updateMany({
        where: { id, approvalStatus: "PENDING" },
        data: {
          approvalStatus: approval,
          approvedAt: approvalAction === "APPROVE" ? approvedAt : null,
          approvedById: admin.id,
          ...(approvalAction === "APPROVE" ? {} : { employmentStatus: "INACTIVE" }),
        },
      });
      if (result.count !== 1) return false;
      await tx.employeeEmploymentHistory.create({
        data: {
          employeeId: id,
          changeType: "STATUS_CHANGE",
          effectiveAt: approvedAt,
          oldValue: "PENDING_APPROVAL",
          newValue: approval,
          reason: `Employee record ${approvalAction.toLowerCase()}d`,
          recordedById: admin.id,
        },
      });
      return true;
    });
    if (!changed) return respond("This employee record is no longer pending approval.", 409);
    return respond(`Employee record ${approvalAction.toLowerCase()}d.`, 200, true);
  }

  const update: Prisma.EmployeeUpdateInput = {};
  const history: Array<{
    changeType: "JOB_TITLE_CHANGE" | "DEPARTMENT_TRANSFER" | "STATUS_CHANGE";
    oldValue: string | null;
    newValue: string | null;
  }> = [];
  const stringLimits: Record<string, number> = {
    fullName: 100,
    email: 254,
    phone: 30,
    alternatePhone: 30,
    photoUrl: 2048,
    jobTitle: 100,
    notes: 2000,
  };

  for (const [field, maxLength] of Object.entries(stringLimits)) {
    if (!Object.hasOwn(data, field)) continue;
    if (typeof data[field] !== "string") {
      return respond(`Invalid ${field}.`, 400);
    }
    const value = (data[field] as string).trim();
    if (value.length > maxLength) return respond(`${field} is too long.`, 400);
    if (["fullName", "phone", "jobTitle"].includes(field) && value.length < 2) {
      return respond(`${field} must contain at least 2 characters.`, 400);
    }
    if (field === "email" && value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      return respond("Enter a valid work email address or leave it blank.", 400);
    }
    if (field === "photoUrl" && !isValidEmployeePhotoReference(value)) {
      return respond("Upload a valid profile photo.", 400);
    }
    if (field === "fullName") update.fullName = value.replace(/\s+/g, " ");
    if (field === "email") update.email = value ? value.toLowerCase() : null;
    if (field === "phone") update.phone = value;
    if (field === "alternatePhone") update.alternatePhone = value || null;
    if (field === "photoUrl") update.photoUrl = value || null;
    if (field === "jobTitle") {
      update.jobTitle = value;
      if (value !== employee.jobTitle) {
        history.push({
          changeType: "JOB_TITLE_CHANGE",
          oldValue: employee.jobTitle,
          newValue: value,
        });
      }
    }
    if (field === "notes") update.notes = value || null;
  }

  if (Object.hasOwn(data, "departmentId")) {
    if (typeof data.departmentId !== "string" || !data.departmentId) {
      return respond("Select a department.", 400);
    }
    const department = await prisma.department.findFirst({
      where: { id: data.departmentId, isActive: true },
      select: { id: true },
    });
    if (!department) return respond("Selected department is unavailable.", 400);
    update.department = { connect: { id: department.id } };
    if (employee.departmentId !== department.id) {
      history.push({
        changeType: "DEPARTMENT_TRANSFER",
        oldValue: employee.departmentId,
        newValue: department.id,
      });
    }
  }

  if (Object.hasOwn(data, "managerId")) {
    if (typeof data.managerId !== "string") return respond("Invalid reporting manager.", 400);
    if (data.managerId === id) return respond("An employee cannot report to themselves.", 400);
    if (data.managerId) {
      const manager = await prisma.employee.findFirst({
        where: {
          id: data.managerId,
          employmentStatus: "ACTIVE",
          approvalStatus: "APPROVED",
          NOT: { id },
        },
        select: { id: true },
      });
      if (!manager) return respond("Selected reporting manager is unavailable.", 400);

      let managerId: string | null = manager.id;
      const visited = new Set<string>();
      while (managerId) {
        if (managerId === id || visited.has(managerId)) {
          return respond("This reporting relationship would create a management cycle.", 400);
        }
        visited.add(managerId);
        const nextManager: { managerId: string | null } | null =
          await prisma.employee.findUnique({
          where: { id: managerId },
          select: { managerId: true },
        });
        managerId = nextManager?.managerId ?? null;
      }
    }
    update.manager = data.managerId
      ? { connect: { id: data.managerId } }
      : { disconnect: true };
  }

  if (Object.hasOwn(data, "employmentType")) {
    if (
      typeof data.employmentType !== "string" ||
      !employmentTypes.includes(data.employmentType as (typeof employmentTypes)[number])
    ) return respond("Invalid employment type.", 400);
    update.employmentType = data.employmentType as (typeof employmentTypes)[number];
  }

  if (Object.hasOwn(data, "employmentStatus")) {
    if (
      typeof data.employmentStatus !== "string" ||
      !employmentStatuses.includes(data.employmentStatus as (typeof employmentStatuses)[number])
    ) return respond("Invalid employment status.", 400);
    update.employmentStatus = data.employmentStatus as (typeof employmentStatuses)[number];
    if (update.employmentStatus !== employee.employmentStatus) {
      history.push({
        changeType: "STATUS_CHANGE",
        oldValue: employee.employmentStatus,
        newValue: update.employmentStatus,
      });
    }
  }

  if (Object.hasOwn(data, "joiningDate")) {
    if (typeof data.joiningDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(data.joiningDate)) {
      return respond("Enter a valid joining date.", 400);
    }
    const joiningDate = new Date(`${data.joiningDate}T00:00:00.000Z`);
    if (
      Number.isNaN(joiningDate.getTime()) ||
      joiningDate.toISOString().slice(0, 10) !== data.joiningDate
    ) return respond("Enter a valid joining date.", 400);
    update.joiningDate = joiningDate;
  }

  if (Object.keys(update).length === 0) {
    return respond("No employee changes were submitted.", 400);
  }

  try {
    await prisma.$transaction(async (tx) => {
      await tx.employee.update({ where: { id }, data: update });
      if (
        employee.adminUserId &&
        (update.employmentStatus === "INACTIVE" ||
          update.employmentStatus === "SUSPENDED")
      ) {
        await tx.adminUser.update({
          where: { id: employee.adminUserId },
          data: { isActive: false },
        });
      }
      for (const change of history) {
        await tx.employeeEmploymentHistory.create({
          data: {
            employeeId: id,
            changeType: change.changeType,
            effectiveAt: new Date(),
            oldValue: change.oldValue,
            newValue: change.newValue,
            recordedById: admin.id,
          },
        });
      }
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return respond("This email address is already associated with another record.", 409);
    }
    console.error("HR EMPLOYEE UPDATE ERROR:", error);
    return respond("Unable to update employee record.", 500);
  }

  return respond("Employee record updated.", 200, true);
}

import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@/app/generated/prisma/client";
import { getAdminSession } from "@/lib/auth";
import { hasPermission } from "@/lib/authorization";
import { prisma } from "@/lib/prisma";
import { notifySuperAdmin } from "@/lib/system-notifications";

const taskPriorities = ["LOW", "NORMAL", "HIGH", "URGENT"] as const;
const attendanceStatuses = ["PRESENT", "ABSENT", "LATE", "HALF_DAY", "EXCUSED"] as const;

function respond(message: string, status: number, success = false) {
  return NextResponse.json(
    { success, message },
    { status, headers: { "Cache-Control": "no-store" } }
  );
}

function isDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== request.nextUrl.origin) return respond("Invalid request origin.", 403);

  const session = await getAdminSession();
  if (!session) return respond("Authentication required.", 401);

  const admin = await prisma.adminUser.findUnique({
    where: { id: session.id },
    select: {
      id: true,
      role: true,
      isActive: true,
      employee: { select: { id: true } },
    },
  });
  if (!admin?.isActive) return respond("Administrator account unavailable.", 403);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return respond("Invalid JSON request.", 400);
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return respond("Invalid workforce operation.", 400);
  }

  const data = body as Record<string, unknown>;
  const action = data.action;
  const employeeId = typeof data.employeeId === "string" ? data.employeeId : "";
  const employee = action !== "LEAVE" && employeeId
    ? await prisma.employee.findFirst({
        where: { id: employeeId, approvalStatus: "APPROVED" },
        select: {
          id: true,
          managerId: true,
          staffId: true,
          fullName: true,
          department: { select: { name: true } },
        },
      })
    : null;

  if (action !== "LEAVE" && !employee) return respond("Select an approved employee.", 400);

  if (
    action !== "LEAVE" &&
    admin.role === "SUPERVISOR" &&
    (!admin.employee || employee?.managerId !== admin.employee.id)
  ) {
    return respond("Supervisors may only manage employees on their team.", 403);
  }

  try {
    if (action === "LEAVE") {
      if (!hasPermission(admin.role, "workforce:approve")) {
        return respond("You are not authorised to review leave requests.", 403);
      }
      const leaveRequestId = typeof data.leaveRequestId === "string" ? data.leaveRequestId : "";
      const decision = data.decision;
      if (!leaveRequestId || (decision !== "APPROVED" && decision !== "REJECTED")) {
        return respond("Invalid leave decision.", 400);
      }
      if (data.reviewNotes !== undefined && typeof data.reviewNotes !== "string") {
        return respond("Invalid leave review notes.", 400);
      }
      const leaveRequest = await prisma.leaveRequest.findUnique({
        where: { id: leaveRequestId },
        select: {
          leaveType: true,
          startDate: true,
          endDate: true,
          employee: {
            select: {
              id: true,
              staffId: true,
              fullName: true,
              department: { select: { name: true } },
            },
          },
        },
      });
      if (!leaveRequest) {
        return respond("Leave request is unavailable or already reviewed.", 409);
      }

      const result = await prisma.leaveRequest.updateMany({
        where: { id: leaveRequestId, status: "PENDING" },
        data: {
          status: decision,
          reviewedByAdminId: admin.id,
          reviewedAt: new Date(),
          reviewNotes: typeof data.reviewNotes === "string" ? data.reviewNotes.trim().slice(0, 2000) : null,
        },
      });
      if (result.count !== 1) return respond("Leave request is unavailable or already reviewed.", 409);
      await notifySuperAdmin({
        eventType: "LEAVE_REQUEST_REVIEWED",
        subject: `Leave request ${decision.toLowerCase()}`,
        details: {
          employeeId: leaveRequest.employee.id,
          staffId: leaveRequest.employee.staffId,
          employeeName: leaveRequest.employee.fullName,
          Department: leaveRequest.employee.department.name,
          "Leave type": leaveRequest.leaveType,
          Period: `${leaveRequest.startDate.toISOString().slice(0, 10)} to ${leaveRequest.endDate.toISOString().slice(0, 10)}`,
          Status: decision,
        },
      });
      return respond(`Leave request ${decision.toLowerCase()}.`, 200, true);
    }

    if (!employee) return respond("Select an approved employee.", 400);

    if (action === "TASK") {
      if (!hasPermission(admin.role, "workforce:team")) {
        return respond("You are not authorised to assign staff tasks.", 403);
      }
      const title = typeof data.title === "string" ? data.title.trim() : "";
      const description = typeof data.description === "string" ? data.description.trim() : "";
      const priority = data.priority;
      if (title.length < 2 || title.length > 160) return respond("Task title must contain 2-160 characters.", 400);
      if (description.length > 2000) return respond("Task description is too long.", 400);
      if (
        typeof priority !== "string" ||
        !taskPriorities.includes(priority as (typeof taskPriorities)[number])
      ) return respond("Select a valid task priority.", 400);
      const dueDate = data.dueDate ? (isDate(data.dueDate) ? new Date(`${data.dueDate}T00:00:00.000Z`) : null) : null;
      if (data.dueDate && !dueDate) return respond("Enter a valid task due date.", 400);
      const task = await prisma.staffTask.create({
        data: {
          title,
          description: description || null,
          priority: priority as (typeof taskPriorities)[number],
          dueDate,
          employeeId: employee.id,
          createdByAdminId: admin.id,
        },
        select: { id: true, title: true, status: true },
      });
      await notifySuperAdmin({
        eventType: "STAFF_TASK_ASSIGNED",
        subject: "A new staff task was assigned",
        details: {
          employeeId: employee.id,
          staffId: employee.staffId,
          employeeName: employee.fullName,
          Department: employee.department.name,
          Task: task.title,
          Priority: priority,
          ...(dueDate
            ? { "Due date": dueDate.toISOString().slice(0, 10) }
            : {}),
        },
      });
      return NextResponse.json({ success: true, message: "Task assigned.", task }, { status: 201 });
    }

    if (action === "ATTENDANCE") {
      if (!hasPermission(admin.role, "workforce:team")) {
        return respond("You are not authorised to record attendance.", 403);
      }
      if (!isDate(data.date)) return respond("Enter a valid attendance date.", 400);
      if (
        typeof data.status !== "string" ||
        !attendanceStatuses.includes(data.status as (typeof attendanceStatuses)[number])
      ) return respond("Select a valid attendance status.", 400);
      const date = new Date(`${data.date}T00:00:00.000Z`);
      await prisma.attendance.upsert({
        where: { employeeId_date: { employeeId: employee.id, date } },
        create: {
          employeeId: employee.id,
          date,
          status: data.status as (typeof attendanceStatuses)[number],
          recordedByAdminId: admin.id,
        },
        update: {
          status: data.status as (typeof attendanceStatuses)[number],
          recordedByAdminId: admin.id,
        },
      });
      await notifySuperAdmin({
        eventType: "ATTENDANCE_RECORDED",
        subject: "Staff attendance was recorded",
        details: {
          employeeId: employee.id,
          staffId: employee.staffId,
          employeeName: employee.fullName,
          Department: employee.department.name,
          Date: data.date,
          Status: data.status,
        },
      });
      return respond("Attendance saved.", 200, true);
    }

    if (action === "REVIEW") {
      if (!hasPermission(admin.role, "workforce:manage")) {
        return respond("You are not authorised to create performance reviews.", 403);
      }
      if (
        !Number.isInteger(Number(data.rating)) ||
        Number(data.rating) < 1 ||
        Number(data.rating) > 5
      ) return respond("Review rating must be between 1 and 5.", 400);
      if (!isDate(data.periodStart) || !isDate(data.periodEnd) || data.periodEnd < data.periodStart) {
        return respond("Enter a valid review period.", 400);
      }
      const optionalText = ["strengths", "improvements", "comments", "goals"] as const;
      for (const key of optionalText) {
        if (data[key] !== undefined && (typeof data[key] !== "string" || data[key].length > 2000)) {
          return respond(`Review ${key} must not exceed 2,000 characters.`, 400);
        }
      }
      const review = await prisma.performanceReview.create({
        data: {
          employeeId: employee.id,
          reviewerAdminId: admin.id,
          reviewDate: new Date(),
          periodStart: new Date(`${data.periodStart}T00:00:00.000Z`),
          periodEnd: new Date(`${data.periodEnd}T00:00:00.000Z`),
          rating: Number(data.rating),
          strengths: typeof data.strengths === "string" ? data.strengths.trim() || null : null,
          improvements: typeof data.improvements === "string" ? data.improvements.trim() || null : null,
          comments: typeof data.comments === "string" ? data.comments.trim() || null : null,
          goals: typeof data.goals === "string" ? data.goals.trim() || null : null,
        },
        select: { periodStart: true, periodEnd: true },
      });
      await notifySuperAdmin({
        eventType: "PERFORMANCE_REVIEW_CREATED",
        subject: "A staff performance review is available",
        details: {
          employeeId: employee.id,
          staffId: employee.staffId,
          employeeName: employee.fullName,
          Department: employee.department.name,
          Period: `${review.periodStart.toISOString().slice(0, 10)} to ${review.periodEnd.toISOString().slice(0, 10)}`,
        },
      });
      return respond("Performance review saved.", 201, true);
    }

    return respond("Unknown workforce operation.", 400);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      console.error("HR WORKFORCE OPERATION DATABASE ERROR:", error.code, error.message);
    } else {
      console.error("HR WORKFORCE OPERATION ERROR:", error);
    }
    return respond("Unable to complete workforce operation.", 500);
  }
}

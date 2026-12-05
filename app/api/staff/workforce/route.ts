import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { notifySuperAdmin } from "@/lib/system-notifications";

function response(data: object, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

async function getEmployee() {
  const session = await getAdminSession();
  if (!session || (session.role !== "STAFF" && session.role !== "SUPERVISOR")) {
    return { session: null, employee: null };
  }
  const employee = await prisma.employee.findUnique({
    where: { adminUserId: session.id },
    select: {
      id: true,
      approvalStatus: true,
      staffId: true,
      fullName: true,
      department: { select: { name: true } },
    },
  });
  return { session, employee };
}

export async function GET() {
  const { session, employee } = await getEmployee();
  if (!session) return response({ success: false, message: "Authentication required." }, 401);
  if (!employee || employee.approvalStatus !== "APPROVED") {
    return response({ success: true, employee: null, tasks: [], attendance: [], reviews: [] });
  }

  const [profile, tasks, attendance, reviews] = await Promise.all([
    prisma.employee.findUnique({
      where: { id: employee.id },
      select: {
        staffId: true, fullName: true, email: true, phone: true, alternatePhone: true,
        photoUrl: true, jobTitle: true, employmentStatus: true, joiningDate: true,
        department: { select: { name: true } },
        manager: { select: { fullName: true, email: true } },
      },
    }),
    prisma.staffTask.findMany({
      where: { employeeId: employee.id, status: { in: ["PENDING", "IN_PROGRESS"] } },
      orderBy: [{ priority: "desc" }, { dueDate: "asc" }, { createdAt: "desc" }],
      take: 30,
      select: { id: true, title: true, description: true, status: true, priority: true, dueDate: true },
    }),
    prisma.attendance.findMany({
      where: { employeeId: employee.id },
      orderBy: { date: "desc" },
      take: 30,
      select: { date: true, status: true, checkIn: true, checkOut: true },
    }),
    prisma.performanceReview.findMany({
      where: { employeeId: employee.id },
      orderBy: { reviewDate: "desc" },
      take: 5,
      select: { reviewDate: true, periodStart: true, periodEnd: true, rating: true, comments: true, goals: true },
    }),
  ]);
  return response({ success: true, employee: profile, tasks, attendance, reviews });
}

export async function PATCH(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== request.nextUrl.origin) {
    return response({ success: false, message: "Invalid request origin." }, 403);
  }
  const { session, employee } = await getEmployee();
  if (!session) return response({ success: false, message: "Authentication required." }, 401);
  if (!employee || employee.approvalStatus !== "APPROVED") {
    return response({ success: false, message: "No approved employee profile is linked to this account." }, 404);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return response({ success: false, message: "Invalid JSON request." }, 400);
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return response({ success: false, message: "Invalid task update." }, 400);
  }
  const data = body as Record<string, unknown>;
  if (
    typeof data.taskId !== "string" ||
    (data.status !== "IN_PROGRESS" && data.status !== "COMPLETED")
  ) {
    return response({ success: false, message: "Invalid task update." }, 400);
  }

  const task = await prisma.staffTask.findFirst({
    where: {
      id: data.taskId,
      employeeId: employee.id,
      status: { in: ["PENDING", "IN_PROGRESS"] },
    },
    select: { id: true, title: true, createdByAdminId: true },
  });
  if (!task) {
    return response({ success: false, message: "Task not found or no longer active." }, 404);
  }

  const updated = await prisma.staffTask.updateMany({
    where: { id: data.taskId, employeeId: employee.id, status: { in: ["PENDING", "IN_PROGRESS"] } },
    data: {
      status: data.status,
      completedAt: data.status === "COMPLETED" ? new Date() : null,
    },
  });
  if (updated.count !== 1) {
    return response({ success: false, message: "Task not found or no longer active." }, 404);
  }

  if (data.status === "COMPLETED") {
    await notifySuperAdmin({
      eventType: "STAFF_TASK_COMPLETED",
      subject: "A staff task was completed",
      details: {
        employeeId: employee.id,
        staffId: employee.staffId,
        employeeName: employee.fullName,
        Department: employee.department.name,
        Task: task.title,
        Status: "COMPLETED",
        taskCreatorId: task.createdByAdminId,
      },
    });
  }

  return response({ success: true, message: "Task status updated." });
}

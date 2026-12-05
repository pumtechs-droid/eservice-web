import { NextRequest, NextResponse } from "next/server";

import { getAdminSession } from "@/lib/auth";
import { hasPermission } from "@/lib/authorization";
import {
  fillEmployeeDocumentFields,
  employmentDocumentTypes,
} from "@/lib/employment-documents";
import { prisma } from "@/lib/prisma";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function response(success: boolean, message: string, status = 200, data?: object) {
  return NextResponse.json(
    { success, message, ...data },
    { status, headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== request.nextUrl.origin) {
    return response(false, "Invalid request origin.", 403);
  }

  const session = await getAdminSession();
  if (!session) return response(false, "Authentication required.", 401);

  const admin = await prisma.adminUser.findUnique({
    where: { id: session.id },
    select: { id: true, isActive: true, role: true },
  });
  if (!admin?.isActive || !hasPermission(admin.role, "workforce:manage")) {
    return response(false, "You are not authorised to create employee documents.", 403);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return response(false, "Invalid JSON request.", 400);
  }
  if (!isRecord(body)) {
    return response(false, "Invalid employee document request.", 400);
  }

  const employeeId =
    typeof body.employeeId === "string" ? body.employeeId.trim() : "";
  const documentType =
    typeof body.documentType === "string"
      ? employmentDocumentTypes.find((item) => item === body.documentType)
      : undefined;
  if (!employeeId || !documentType) {
    return response(false, "Select an employee and document type.", 400);
  }

  const [employee, template] = await Promise.all([
    prisma.employee.findUnique({
      where: { id: employeeId },
      select: {
        id: true,
        fullName: true,
        staffId: true,
        jobTitle: true,
        joiningDate: true,
        employmentType: true,
        approvalStatus: true,
        department: { select: { name: true } },
        manager: { select: { fullName: true } },
      },
    }),
    prisma.employeeDocumentTemplate.findUnique({
      where: { documentType },
      select: { id: true, documentType: true, title: true, content: true },
    }),
  ]);

  if (!employee || employee.approvalStatus === "REJECTED") {
    return response(false, "Employee record is unavailable.", 404);
  }
  if (!template) {
    return response(false, "Save the editable template before generating a document.", 409);
  }

  try {
    const document = await prisma.employeeDocument.create({
      data: {
        documentType: template.documentType,
        title: template.title,
        content: fillEmployeeDocumentFields(template.content, employee),
        employeeId: employee.id,
        templateId: template.id,
        createdByAdminId: admin.id,
      },
      select: { id: true, title: true, deliveryStatus: true },
    });

    return response(true, "Unsigned draft document created.", 201, { document });
  } catch (error) {
    console.error("HR EMPLOYEE DOCUMENT CREATE ERROR:", error);
    return response(false, "Unable to create the employee document.", 500);
  }
}

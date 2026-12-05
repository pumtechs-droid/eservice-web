import { NextRequest, NextResponse } from "next/server";

import { Prisma } from "@/app/generated/prisma/client";
import {
  employmentDocumentTypes,
  type EmploymentDocumentType,
} from "@/lib/employment-documents";
import { getAdminSession } from "@/lib/auth";
import { hasPermission } from "@/lib/authorization";
import { prisma } from "@/lib/prisma";

function isDocumentType(value: unknown): value is EmploymentDocumentType {
  return (
    typeof value === "string" &&
    employmentDocumentTypes.some((documentType) => documentType === value)
  );
}

function response(success: boolean, message: string, status = 200) {
  return NextResponse.json(
    { success, message },
    { status, headers: { "Cache-Control": "no-store" } }
  );
}

export async function PUT(request: NextRequest) {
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
    return response(false, "You are not authorised to manage HR templates.", 403);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return response(false, "Invalid JSON request.", 400);
  }
  if (
    typeof body !== "object" ||
    body === null ||
    Array.isArray(body) ||
    !("templates" in body) ||
    !Array.isArray(body.templates) ||
    body.templates.length !== employmentDocumentTypes.length
  ) {
    return response(false, "Submit both HR document templates.", 400);
  }

  const templates: Array<{
    documentType: EmploymentDocumentType;
    title: string;
    content: string;
  }> = [];
  for (const value of body.templates) {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      return response(false, "Invalid HR document template.", 400);
    }

    const data = value as Record<string, unknown>;
    if (
      !isDocumentType(data.documentType) ||
      typeof data.title !== "string" ||
      typeof data.content !== "string"
    ) {
      return response(false, "Invalid HR document template fields.", 400);
    }

    const title = data.title.trim();
    const content = data.content.trim();
    if (title.length < 3 || title.length > 120) {
      return response(false, "Template titles must contain 3-120 characters.", 400);
    }
    if (content.length < 10 || content.length > 40_000) {
      return response(false, "Template content must contain 10-40,000 characters.", 400);
    }
    templates.push({ documentType: data.documentType, title, content });
  }

  if (new Set(templates.map((template) => template.documentType)).size !== employmentDocumentTypes.length) {
    return response(false, "Submit one template for each document type.", 400);
  }

  try {
    await prisma.$transaction(
      templates.map((template) =>
        prisma.employeeDocumentTemplate.upsert({
          where: { documentType: template.documentType },
          create: {
            ...template,
            updatedByAdminId: admin.id,
          },
          update: {
            title: template.title,
            content: template.content,
            updatedByAdminId: admin.id,
          },
        })
      )
    );
    return response(true, "HR document templates saved.");
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      console.error("HR DOCUMENT TEMPLATE DATABASE ERROR:", error.code);
    } else {
      console.error("HR DOCUMENT TEMPLATE SAVE ERROR:", error);
    }
    return response(false, "Unable to save HR document templates.", 500);
  }
}

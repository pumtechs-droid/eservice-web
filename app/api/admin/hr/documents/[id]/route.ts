import { NextRequest, NextResponse } from "next/server";

import { getAdminSession } from "@/lib/auth";
import { hasPermission } from "@/lib/authorization";
import { prisma } from "@/lib/prisma";

type RouteContext = { params: Promise<{ id: string }> };

function response(success: boolean, message: string, status = 200) {
  return NextResponse.json(
    { success, message },
    { status, headers: { "Cache-Control": "no-store" } }
  );
}

export async function PATCH(request: NextRequest, context: RouteContext) {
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
    return response(false, "You are not authorised to edit employee documents.", 403);
  }

  const { id } = await context.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    return response(false, "Invalid employee document identifier.", 400);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return response(false, "Invalid JSON request.", 400);
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return response(false, "Invalid employee document content.", 400);
  }

  const values = body as Record<string, unknown>;
  if (typeof values.title !== "string" || typeof values.content !== "string") {
    return response(false, "Document title and content are required.", 400);
  }
  const title = values.title.trim();
  const content = values.content.trim();
  if (title.length < 3 || title.length > 120) {
    return response(false, "Document titles must contain 3-120 characters.", 400);
  }
  if (content.length < 10 || content.length > 40_000) {
    return response(false, "Document content must contain 10-40,000 characters.", 400);
  }

  try {
    const updated = await prisma.employeeDocument.updateMany({
      where: { id, deliveryStatus: { in: ["DRAFT", "FAILED"] } },
      data: { title, content },
    });
    if (updated.count !== 1) {
      const document = await prisma.employeeDocument.findUnique({
        where: { id },
        select: { id: true },
      });
      return document
        ? response(false, "This document can no longer be edited.", 409)
        : response(false, "Employee document not found.", 404);
    }

    return response(true, "Employee document draft saved.");
  } catch (error) {
    console.error("HR EMPLOYEE DOCUMENT UPDATE ERROR:", error);
    return response(false, "Unable to save the employee document.", 500);
  }
}

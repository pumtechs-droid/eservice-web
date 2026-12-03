import { get } from "@vercel/blob";
import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { hasPermission } from "@/lib/authorization";
import { isEmployeePhotoPath } from "@/lib/employee-photo";
import { prisma } from "@/lib/prisma";

export async function GET(request: NextRequest) {
  const session = await getAdminSession();
  if (!session || !hasPermission(session.role, "workforce:read")) {
    return NextResponse.json({ message: "Authentication required." }, { status: 401 });
  }

  const pathname = request.nextUrl.searchParams.get("pathname");
  if (!pathname || !isEmployeePhotoPath(pathname)) {
    return NextResponse.json({ message: "Photo not found." }, { status: 404 });
  }

  const admin = await prisma.adminUser.findUnique({
    where: { id: session.id },
    select: {
      id: true,
      role: true,
      isActive: true,
      employee: { select: { id: true } },
    },
  });
  if (!admin?.isActive || !hasPermission(admin.role, "workforce:read")) {
    return NextResponse.json({ message: "Authentication required." }, { status: 401 });
  }

  const employee = await prisma.employee.findFirst({
    where: {
      photoUrl: pathname,
      ...(admin.role === "SUPERVISOR"
        ? {
            OR: [
              { id: admin.employee?.id ?? "__no_team__" },
              { managerId: admin.employee?.id ?? "__no_team__" },
            ],
          }
        : {}),
    },
    select: { id: true },
  });
  if (!employee) {
    return NextResponse.json({ message: "Photo not found." }, { status: 404 });
  }

  try {
    const blob = await get(pathname, { access: "private" });
    if (!blob || blob.statusCode !== 200 || blob.blob.contentType !== "image/webp") {
      return NextResponse.json({ message: "Photo not found." }, { status: 404 });
    }

    return new NextResponse(blob.stream, {
      headers: {
        "Content-Type": "image/webp",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("STAFF PHOTO RETRIEVAL ERROR:", error);
    return NextResponse.json({ message: "Unable to retrieve staff photo." }, { status: 500 });
  }
}

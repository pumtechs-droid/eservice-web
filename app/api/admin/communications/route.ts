import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAdminSession } from "@/lib/auth";

export async function GET() {
  const session = await getAdminSession();

  if (!session) {
    return NextResponse.json({ success: false }, { status: 401 });
  }

  const admin = await prisma.adminUser.findUnique({
    where: { id: session.id },
    select: { id: true, email: true, isActive: true },
  });

  if (!admin?.isActive) {
    return NextResponse.json({ success: false }, { status: 401 });
  }

  const where = {
    recipientType: "ADMIN",
    OR: [
      { recipientId: session.id },
      ...(admin.email
        ? [{ recipientEmail: admin.email.toLowerCase() }]
        : []),
    ],
  };
  const [messages, unread] = await Promise.all([
    prisma.communicationMessage.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    prisma.communicationMessage.count({
      where: { ...where, readAt: null },
    }),
  ]);

  return NextResponse.json(
    {
      success: true,
      messages,
      unread,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function PATCH(request: NextRequest) {
  const session = await getAdminSession();

  if (!session) {
    return NextResponse.json({ success: false }, { status: 401 });
  }

  const admin = await prisma.adminUser.findUnique({
    where: { id: session.id },
    select: { id: true, email: true, isActive: true },
  });

  if (!admin?.isActive) {
    return NextResponse.json({ success: false }, { status: 401 });
  }

  const payload = await request.json().catch(() => null);
  const id = typeof payload?.id === "string" ? payload.id : "";
  const markAll = payload?.all === true;

  if (markAll) {
    const recipientFilter = {
      recipientType: "ADMIN",
      OR: [
        { recipientId: session.id },
        ...(admin.email
          ? [{ recipientEmail: admin.email.toLowerCase() }]
          : []),
      ],
    };

    const result = await prisma.communicationMessage.updateMany({
      where: {
        readAt: null,
        ...recipientFilter,
      },
      data: { readAt: new Date() },
    });

    return NextResponse.json(
      { success: true, updated: result.count },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!id) {
    return NextResponse.json(
      { success: false, message: "Message ID is required." },
      { status: 400 }
    );
  }

  const result = await prisma.communicationMessage.updateMany({
    where: {
      id,
      recipientType: "ADMIN",
      readAt: null,
      OR: [
        { recipientId: session.id },
        ...(admin.email
          ? [{ recipientEmail: admin.email.toLowerCase() }]
          : []),
      ],
    },
    data: { readAt: new Date() },
  });

  return NextResponse.json({ success: true, updated: result.count });
}

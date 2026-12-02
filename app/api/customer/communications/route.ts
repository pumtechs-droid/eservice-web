import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCustomerSession } from "@/lib/customer-auth";

export async function GET() {
  const session = await getCustomerSession();

  if (!session) {
    return NextResponse.json({ success: false }, { status: 401 });
  }

  const where = {
    recipientType: "CUSTOMER",
    OR: [
      { recipientId: session.id },
      ...(session.email
        ? [{ recipientEmail: session.email.toLowerCase() }]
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
  const session = await getCustomerSession();

  if (!session) {
    return NextResponse.json({ success: false }, { status: 401 });
  }

  const payload = await request.json().catch(() => null);
  const id = typeof payload?.id === "string" ? payload.id : "";
  const markAll = payload?.all === true;

  if (markAll) {
    const result = await prisma.communicationMessage.updateMany({
      where: {
        readAt: null,
        recipientType: "CUSTOMER",
        OR: [
          { recipientId: session.id },
          ...(session.email
            ? [{ recipientEmail: session.email.toLowerCase() }]
            : []),
        ],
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
      recipientType: "CUSTOMER",
      readAt: null,
      OR: [
        { recipientId: session.id },
        ...(session.email
          ? [{ recipientEmail: session.email.toLowerCase() }]
          : []),
      ],
    },
    data: { readAt: new Date() },
  });

  return NextResponse.json({ success: true, updated: result.count });
}

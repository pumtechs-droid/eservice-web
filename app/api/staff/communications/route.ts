import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
function unauthorized() {
  return NextResponse.json(
    { success: false, message: "Staff authentication required." },
    { status: 401 }
  );
}

function forbidden() {
  return NextResponse.json(
    { success: false, message: "Staff communication access only." },
    { status: 403 }
  );
}

function recipientScope(session: { id: string; email: string }) {
  return {
    recipientType: "STAFF",
    OR: [
      { recipientId: session.id },
      { recipientEmail: session.email.toLowerCase() },
    ],
  };
}

export async function GET() {
  try {
    const session = await getAdminSession();

    if (!session) return unauthorized();
    if (session.role !== "STAFF" && session.role !== "SUPERVISOR") {
      return forbidden();
    }

    const where = recipientScope(session);

    const [messages, unread] = await Promise.all([
      prisma.communicationMessage.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: 100,
        select: {
          id: true,
          subject: true,
          body: true,
          category: true,
          metadata: true,
          readAt: true,
          createdAt: true,
        },
      }),
      prisma.communicationMessage.count({
        where: { ...where, readAt: null },
      }),
    ]);

    return NextResponse.json({
      success: true,
      messages,
      unread,
    });
  } catch (error) {
    console.error("STAFF_COMMUNICATIONS_GET_ERROR:", error);
    return NextResponse.json(
      { success: false, message: "Unable to load staff notifications." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const session = await getAdminSession();

    if (!session) return unauthorized();
    if (session.role !== "STAFF" && session.role !== "SUPERVISOR") {
      return forbidden();
    }

    const payload: unknown = await request.json().catch(() => null);

    if (
      typeof payload !== "object" ||
      payload === null
    ) {
      return NextResponse.json(
        { success: false, message: "Invalid notification update." },
        { status: 400 }
      );
    }

    const data = payload as Record<string, unknown>;
    const where = recipientScope(session);

    let result;

    if (data.all === true) {
      result = await prisma.communicationMessage.updateMany({
        where: {
          ...where,
          readAt: null,
        },
        data: { readAt: new Date() },
      });
    } else if (typeof data.id === "string" && data.id.length > 0) {
      result = await prisma.communicationMessage.updateMany({
        where: {
          ...where,
          id: data.id,
          readAt: null,
        },
        data: { readAt: new Date() },
      });
    } else {
      return NextResponse.json(
        { success: false, message: "A valid notification ID or all=true is required." },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      updated: result.count,
    });
  } catch (error) {
    console.error("STAFF_COMMUNICATIONS_PATCH_ERROR:", error);
    return NextResponse.json(
      { success: false, message: "Unable to update staff notification." },
      { status: 500 }
    );
  }
}


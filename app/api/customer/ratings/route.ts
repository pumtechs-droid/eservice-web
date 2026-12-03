import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@/app/generated/prisma/client";
import { getCustomerSession } from "@/lib/customer-auth";
import { prisma } from "@/lib/prisma";

function respond(message: string, status: number, success = false) {
  return NextResponse.json(
    { success, message },
    { status, headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== request.nextUrl.origin) return respond("Invalid request origin.", 403);
  const customer = await getCustomerSession();
  if (!customer) return respond("Sign in to rate a completed request.", 401);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return respond("Invalid JSON request.", 400);
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return respond("Invalid rating.", 400);
  }
  const data = body as Record<string, unknown>;
  if (
    typeof data.requestId !== "string" ||
    typeof data.rating !== "number" ||
    !Number.isInteger(data.rating) ||
    data.rating < 1 ||
    data.rating > 5
  ) return respond("Choose a rating from 1 to 5.", 400);
  if (data.feedback !== undefined && (typeof data.feedback !== "string" || data.feedback.length > 1000)) {
    return respond("Feedback must not exceed 1,000 characters.", 400);
  }

  const serviceRequest = await prisma.serviceRequest.findFirst({
    where: { id: data.requestId, customerId: customer.id, status: "COMPLETED" },
    select: { id: true, assignedEmployeeId: true },
  });
  if (!serviceRequest) return respond("Completed request not found.", 404);

  try {
    await prisma.customerRating.create({
      data: {
        requestId: serviceRequest.id,
        customerId: customer.id,
        employeeId: serviceRequest.assignedEmployeeId,
        rating: data.rating,
        feedback: typeof data.feedback === "string" ? data.feedback.trim() || null : null,
      },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return respond("This request has already been rated.", 409);
    }
    console.error("CUSTOMER RATING ERROR:", error);
    return respond("Unable to save the rating.", 500);
  }
  return respond("Thank you for rating our service.", 201, true);
}

import { NextRequest, NextResponse } from "next/server";

import { hashNewsletterToken, isNewsletterToken } from "@/lib/newsletter";
import { prisma } from "@/lib/prisma";

function redirect(request: NextRequest, path: string) {
  return NextResponse.redirect(new URL(path, request.nextUrl.origin), 303);
}

export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== request.nextUrl.origin) {
    return new NextResponse("Invalid request origin.", { status: 403 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return redirect(request, "/newsletter/try-again");
  }

  const token = formData.get("token");
  if (!isNewsletterToken(token)) {
    return redirect(request, "/newsletter/try-again");
  }

  try {
    const updated = await prisma.newsletterSubscription.updateMany({
      where: {
        confirmationTokenHash: hashNewsletterToken(token),
        status: "PENDING",
        confirmationExpiresAt: { gt: new Date() },
      },
      data: {
        status: "CONFIRMED",
        confirmedAt: new Date(),
        confirmationTokenHash: null,
        confirmationExpiresAt: null,
      },
    });
    return redirect(
      request,
      updated.count === 1
        ? "/newsletter/confirmed"
        : "/newsletter/try-again"
    );
  } catch (error) {
    console.error("NEWSLETTER CONFIRMATION ERROR:", error);
    return redirect(request, "/newsletter/try-again");
  }
}

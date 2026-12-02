import { NextRequest, NextResponse } from "next/server";
import {
  clearAdminSession,
  clearAdminPasswordChangeSession,
} from "@/lib/auth";

export async function POST(request: NextRequest) {
  await clearAdminSession();
  await clearAdminPasswordChangeSession();

  return NextResponse.redirect(
    new URL("/admin/login?loggedOut=1", request.url),
    303
  );
}

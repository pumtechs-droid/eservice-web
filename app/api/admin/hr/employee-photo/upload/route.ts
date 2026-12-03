import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { hasPermission } from "@/lib/authorization";
import { isEmployeePhotoPath } from "@/lib/employee-photo";

export async function POST(request: NextRequest) {
  let body: HandleUploadBody;
  try {
    body = (await request.json()) as HandleUploadBody;
  } catch {
    return NextResponse.json({ error: "Invalid upload request." }, { status: 400 });
  }

  try {
    const result = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname) => {
        const origin = request.headers.get("origin");
        if (!origin || origin !== request.nextUrl.origin) {
          throw new Error("Invalid upload request origin.");
        }

        const session = await getAdminSession();
        if (!session || !hasPermission(session.role, "workforce:manage")) {
          throw new Error("You are not authorised to upload staff photos.");
        }
        if (!isEmployeePhotoPath(pathname)) {
          throw new Error("Invalid staff photo path.");
        }

        return {
          allowedContentTypes: ["image/webp"],
          maximumSizeInBytes: 512 * 1024,
          addRandomSuffix: true,
        };
      },
    });

    return NextResponse.json(result);
  } catch (error) {
    console.error("STAFF PHOTO UPLOAD ERROR:", error);
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Unable to upload staff photo.",
      },
      { status: 400 }
    );
  }
}

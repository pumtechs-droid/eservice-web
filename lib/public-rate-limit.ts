import "server-only";

import { createHmac } from "node:crypto";

import { prisma } from "@/lib/prisma";

type RateLimitRow = {
  count: number;
  windowStartedAt: Date;
};

export async function consumePublicRateLimit(
  request: Request,
  endpoint: string,
  limit: number,
  windowMs: number
) {
  const secret = process.env.ADMIN_SESSION_SECRET?.trim();
  if (!secret) {
    throw new Error("ADMIN_SESSION_SECRET is required for public rate limiting.");
  }

  const forwardedIp = request.headers
    .get("x-forwarded-for")
    ?.split(",")[0]
    ?.trim();
  const ip = request.headers.get("x-real-ip")?.trim() || forwardedIp || "unknown";
  const id = createHmac("sha256", secret)
    .update(`${endpoint}:${ip}`)
    .digest("hex");
  const now = new Date();
  const cutoff = new Date(now.getTime() - windowMs);
  const rows = await prisma.$queryRaw<RateLimitRow[]>`
    INSERT INTO "PublicEndpointRateLimit" ("id", "count", "windowStartedAt", "updatedAt")
    VALUES (${id}, 1, ${now}, ${now})
    ON CONFLICT ("id") DO UPDATE SET
      "count" = CASE
        WHEN "PublicEndpointRateLimit"."windowStartedAt" <= ${cutoff} THEN 1
        ELSE "PublicEndpointRateLimit"."count" + 1
      END,
      "windowStartedAt" = CASE
        WHEN "PublicEndpointRateLimit"."windowStartedAt" <= ${cutoff} THEN ${now}
        ELSE "PublicEndpointRateLimit"."windowStartedAt"
      END,
      "updatedAt" = ${now}
    RETURNING "count", "windowStartedAt"
  `;

  const bucket = rows[0];
  if (!bucket) throw new Error("Public rate-limit counter was not updated.");

  if (bucket.count === 1) {
    await prisma.publicEndpointRateLimit.deleteMany({
      where: { updatedAt: { lt: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000) } },
    });
  }

  const retryAfterSeconds = Math.max(
    1,
    Math.ceil((bucket.windowStartedAt.getTime() + windowMs - now.getTime()) / 1000)
  );
  return {
    allowed: bucket.count <= limit,
    retryAfterSeconds,
  };
}

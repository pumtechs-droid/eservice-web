import { createHash } from "node:crypto";
import "server-only";

export function hashNewsletterToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function isNewsletterToken(token: unknown): token is string {
  return typeof token === "string" && /^[A-Za-z0-9_-]{43}$/.test(token);
}

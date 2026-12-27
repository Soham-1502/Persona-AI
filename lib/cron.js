import { createHash, timingSafeEqual } from "node:crypto";
import { ApiError } from "@/lib/api";

const digest = (value) => createHash("sha256").update(value).digest();

/** The scheduled routes are public addresses. Vercel sends CRON_SECRET as the Bearer token. */
export function requireCronSecret(req) {
  const secret = process.env.CRON_SECRET;
  const given = req.headers.get("authorization") || "";
  if (!secret || !timingSafeEqual(digest(given), digest(`Bearer ${secret}`))) {
    throw new ApiError(401, "Unauthorized");
  }
}

import { NextResponse } from "next/server";
import { ApiError, clientIp, rateLimit, readJson, route, text } from "@/lib/api";
import { pageOf } from "@/lib/error-places";
import { scrub, storeError } from "@/lib/report-error";

const FIELDS = ["name", "message", "path", "line"];

// Errors from people's browsers (lib/browser-errors.js). Open to guests, so nothing here is trusted.
export const POST = route(async (req) => {
  await rateLimit(`errors:${clientIp(req)}`, 20, 3600);
  const body = await readJson(req);
  if (!Object.keys(body).every((key) => FIELDS.includes(key))) throw new ApiError(400, "Invalid error report");

  const name = scrub(text(body.name, "name", { max: 100 }));
  const given = text(body.message, "message", { max: 500, required: false });
  const message = name === "SyntaxError" ? "" : scrub(given.split("\n")[0]);
  const place = pageOf(text(body.path, "path", { max: 300 }));
  const line = scrub(text(body.line, "line", { max: 300, required: false }).split("\n")[0]);

  await storeError({ source: "browser", place, name, text: [`${name}: ${message}`, line].filter(Boolean).join("\n") });
  return NextResponse.json({ success: true });
});

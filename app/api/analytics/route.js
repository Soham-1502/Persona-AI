import { NextResponse } from "next/server";
import { dayOf } from "@/lib/activity";
import { readJson, requireUser, route, text } from "@/lib/api";
import PageView from "@/models/PageView";

const PAGES = ["dashboard", "inquizzo", "micro-learning", "social-mentor", "confidence-coach"];

// Adds one to today's count for a page, only for users who turned analytics on.
// Video IDs and other details are dropped, and the user is not stored.
export const POST = route(async (req) => {
  const user = await requireUser(req, { name: "analytics", limit: 600 });
  const page = text((await readJson(req)).path, "path", { max: 500 }).split("/")[1];

  if (user.settings.analytics && PAGES.includes(page)) {
    await PageView.updateOne({ day: dayOf(Date.now()), page }, { $inc: { count: 1 } }, { upsert: true });
  }
  return NextResponse.json({ success: true });
});

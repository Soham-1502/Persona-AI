import { NextResponse } from "next/server";
import { requireUser, route } from "@/lib/api";
import { getProgress } from "@/lib/progress";

export const GET = route(async (req) => {
  const user = await requireUser(req);
  return NextResponse.json({ success: true, firstName: user.firstName, ...(await getProgress(user)) });
});

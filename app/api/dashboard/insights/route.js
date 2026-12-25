import { NextResponse } from "next/server";
import { requireUser, route } from "@/lib/api";
import { getInsights } from "@/lib/insights";

export const GET = route(async (req) => {
  const user = await requireUser(req);
  const { streak, insights } = await getInsights(user._id);
  return NextResponse.json({ streak, insights });
});

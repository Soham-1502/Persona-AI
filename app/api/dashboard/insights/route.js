import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { authenticateAndRead } from "@/lib/auth";
import { getInsights } from "@/lib/insights";

export const GET = route(async (req) => {
  const [, { streak, insights }] = await authenticateAndRead(req, getInsights);
  return NextResponse.json({ streak, insights });
});

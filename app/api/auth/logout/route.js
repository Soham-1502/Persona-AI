import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { endSession } from "@/lib/auth";

export const POST = route(async (req) => endSession(req, NextResponse.json({ success: true })));

import { NextResponse } from "next/server";
import { ApiError, idField, readJson, requireUser, route, text } from "@/lib/api";
import VideoNote from "@/models/VideoNote";

export const PATCH = route(async (req, { params }) => {
  const user = await requireUser(req, { name: "notes", limit: 600 });
  const id = idField((await params).id);
  const newText = text((await readJson(req)).text, "Note", { max: 20000 });
  const note = await VideoNote.findOneAndUpdate({ _id: id, userId: user._id }, { $set: { text: newText } });
  if (!note) throw new ApiError(404, "Note not found");
  return NextResponse.json({ success: true });
});

export const DELETE = route(async (req, { params }) => {
  const user = await requireUser(req);
  await VideoNote.deleteOne({ _id: idField((await params).id), userId: user._id });
  return NextResponse.json({ success: true });
});

import { NextResponse } from "next/server";
import { number, readJson, requireUser, route, text } from "@/lib/api";
import { videoIdField } from "@/lib/micro-learning";
import VideoNote from "@/models/VideoNote";

const view = ({ _id, seconds, text }) => ({ id: _id, seconds, text });

// The user's notes for one video, oldest first
export const GET = route(async (req) => {
  const user = await requireUser(req);
  const videoId = videoIdField(new URL(req.url).searchParams.get("videoId"));
  const notes = await VideoNote.find({ userId: user._id, videoId }).sort({ createdAt: 1, _id: 1 }).lean();
  return NextResponse.json({ notes: notes.map(view) });
});

export const POST = route(async (req) => {
  const user = await requireUser(req, { name: "notes", limit: 600 });
  const body = await readJson(req);
  const key = {
    userId: user._id,
    videoId: videoIdField(body.videoId),
    clientId: text(body.clientId, "clientId", { max: 100 }),
  };
  const fields = {
    seconds: number(body.seconds, "seconds", { min: 0, max: 7 * 24 * 60 * 60 }),
    text: text(body.text, "Note", { max: 20000 }),
  };

  const save = () =>
    VideoNote.findOneAndUpdate(key, { $setOnInsert: fields }, { upsert: true, returnDocument: "after" });
  let note;
  try {
    note = await save();
  } catch (error) {
    if (error.code !== 11000) throw error; // the same note arrived twice at the same moment
    note = await save();
  }
  return NextResponse.json({ note: view(note) }, { status: 201 });
});

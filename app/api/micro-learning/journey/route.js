import { NextResponse } from "next/server";
import { ApiError, readJson, requireUser, route } from "@/lib/api";
import { saveLesson } from "@/lib/lesson-progress";
import { videoIdField } from "@/lib/micro-learning";
import { CATEGORIES, categoryOfPlaylist, isCatalogPlaylist } from "@/lib/skill-catalog";
import ActiveQuizSession from "@/models/ActiveQuizSession";
import Claim from "@/models/Claim";
import LessonProgress from "@/models/LessonProgress";

// Videos finished before progress was saved: the claim that gave their XP is all there is
async function claimedVideos(userId) {
  const prefix = `ml-quiz-xp:${userId}:`;
  const claims = await Claim.find({ _id: { $gte: prefix, $lt: `${prefix}\uffff` } }, "_id").lean();
  return claims.map((claim) => claim._id.slice(prefix.length));
}

/** Where the "Continue" button leads for the lesson that is open, at the stage where it was left. */
function openLesson(session) {
  const state = session?.quizState ?? {};
  if (!state.videoId) return null;
  const sessionId = encodeURIComponent(session.sessionId);
  const list = isCatalogPlaylist(state.playlistId) ? state.playlistId : null;
  const href =
    state.stage === "articulation"
      ? `/micro-learning/articulation-round?sessionId=${sessionId}`
      : state.stage === "quiz"
        ? `/micro-learning/quiz?sessionId=${sessionId}`
        : `/micro-learning/video/${encodeURIComponent(state.videoId)}?sessionId=${sessionId}${list ? `&list=${list}` : ""}`;
  return { videoId: state.videoId, playlistId: list, title: state.videoTitle || session.title || "", href };
}

const count = (rows) => ({ watched: rows.length, done: rows.filter((row) => row.doneAt).length });

/**
 * The user's way through Micro-Learning. `watched` counts lessons that were watched or done.
 * With ?playlistId= it also names the videos of that playlist that were watched or done.
 */
export const GET = route(async (req) => {
  const user = await requireUser(req);
  const [rows, session] = await Promise.all([
    LessonProgress.find({ userId: user._id }).sort({ updatedAt: -1 }).lean(),
    ActiveQuizSession.findOne({ userId: user._id, moduleId: "microLearning" }).lean(),
  ]);

  const categories = {};
  for (const category of CATEGORIES) {
    const own = rows.filter((row) => category.playlists.includes(row.playlistId));
    if (own.length) categories[category.slug] = count(own);
  }

  const playlists = {};
  for (const row of rows) if (row.playlistId) (playlists[row.playlistId] ??= []).push(row);
  const current = openLesson(session);
  const last = rows.find((row) => row.playlistId);

  const answer = {
    success: true,
    categories,
    // Most recently used first
    playlists: Object.fromEntries(Object.entries(playlists).map(([id, own]) => [id, count(own)])),
    current,
    lastCategory: categoryOfPlaylist(current?.playlistId ?? last?.playlistId)?.slug ?? null,
  };

  const playlistId = new URL(req.url).searchParams.get("playlistId");
  if (playlistId) {
    const done = new Set([...rows.filter((row) => row.doneAt).map((row) => row.videoId), ...(await claimedVideos(user._id))]);
    answer.done = [...done];
    answer.watched = rows.filter((row) => row.watchedAt && !done.has(row.videoId)).map((row) => row.videoId);
  }
  return NextResponse.json(answer);
});

/** A video ended. Only "watched" can be set here: "done" comes from grading the quiz. */
export const POST = route(async (req) => {
  const user = await requireUser(req, { name: "journey", limit: 200 });
  const body = await readJson(req);
  const videoId = videoIdField(body.videoId);
  const playlistId = body.playlistId || undefined;
  if (playlistId && !isCatalogPlaylist(playlistId)) throw new ApiError(400, "Unknown playlist");

  await saveLesson(user._id, videoId, { playlistId, field: "watchedAt" });
  return NextResponse.json({ success: true });
});

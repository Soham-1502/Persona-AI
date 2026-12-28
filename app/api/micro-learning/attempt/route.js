import { NextResponse } from "next/server";
import { ApiError, readJson, requireUser, route, text } from "@/lib/api";
import { saveLesson } from "@/lib/lesson-progress";
import { videoIdField } from "@/lib/micro-learning";
import { isCatalogPlaylist } from "@/lib/skill-catalog";
import { doOnce } from "@/lib/scoring";
import User from "@/models/User";
import UserAttempt from "@/models/UserAttempt";
import VideoQuiz from "@/models/VideoQuiz";

/** Grades a finished video quiz. `answers` maps question index to the chosen option text. */
export const POST = route(async (req) => {
  const user = await requireUser(req, { name: "ml-attempt", limit: 60 });
  const body = await readJson(req);
  const videoId = videoIdField(body.videoId);
  const sessionId = text(body.sessionId, "sessionId", { max: 100 });
  if (!body.answers || typeof body.answers !== "object") throw new ApiError(400, "answers are required");
  const timeTaken = Math.min(7200, Math.max(0, Math.round(Number(body.timeTaken)) || 0));

  const quiz = await VideoQuiz.findOne({ videoId }).lean();
  if (!quiz?.mcqs?.length) {
    throw new ApiError(404, "This quiz has expired. Please open the video again to get a new one.");
  }

  const results = quiz.mcqs.map((q, i) => {
    const chosen = Object.hasOwn(body.answers, i) ? body.answers[i] : null;
    const userAnswer = q.options.includes(chosen) ? chosen : null;
    return { userAnswer, isCorrect: userAnswer === q.answer, answer: q.answer, explanation: q.explanation };
  });
  const correctCount = results.filter((r) => r.isCorrect).length;

  // The answers are revealed below, so the first result per session is the one that counts
  const scores = results.map((r) => (r.isCorrect ? 10 : r.userAnswer ? 2 : 0));
  await doOnce(`ml-quiz:${user._id}:${sessionId}`, async () => {
    // Clears what an earlier failed save may have left
    await UserAttempt.deleteMany({ userId: user._id, sessionId, moduleId: "microLearning", gameType: "mcq" });
    await UserAttempt.insertMany(
      results.map((r, i) => ({
        moduleId: "microLearning",
        gameType: "mcq",
        userId: user._id,
        username: user.username,
        sessionId,
        question: quiz.mcqs[i].question,
        userAnswer: r.userAnswer || "Skipped",
        correctAnswer: r.answer,
        isCorrect: r.isCorrect,
        score: scores[i],
        timeTaken: Math.round(timeTaken / results.length),
      })),
    );
  });

  // Retakes are fine for practice, but each video gives XP and a completed lesson only once
  const xp = scores.reduce((a, b) => a + b, 0);
  const earned = await doOnce(`ml-quiz-xp:${user._id}:${videoId}`, () =>
    User.updateOne(
      { _id: user._id },
      {
        $inc: {
          "microLearningStats.totalXP": xp,
          "microLearningStats.lessonsCompleted": 1,
        },
        $set: { "microLearningStats.lastLessonDate": new Date() },
      },
    ),
  );

  // Only now is the lesson "done". A playlist that is not in the catalogue is not stored.
  const playlistId = isCatalogPlaylist(body.playlistId) ? body.playlistId : undefined;
  await saveLesson(user._id, videoId, { playlistId, field: "doneAt" });

  return NextResponse.json({ success: true, results, correctCount, xpEarned: earned ? xp : 0 });
});

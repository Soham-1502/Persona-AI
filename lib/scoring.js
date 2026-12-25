import User from "@/models/User";
import UserAttempt from "@/models/UserAttempt";

/** Saves one graded InQuizzo answer and updates the user's totals. */
export async function recordQuizAttempt(user, attempt) {
  await UserAttempt.create({
    ...attempt,
    moduleId: "inQuizzo",
    gameType: "voice",
    userId: user._id,
    username: user.username,
  });

  const [session] = await UserAttempt.aggregate([
    { $match: { userId: user._id, moduleId: "inQuizzo", sessionId: attempt.sessionId } },
    { $group: { _id: null, total: { $sum: "$score" }, count: { $sum: 1 } } },
  ]);

  // Atomic, so answers saved at the same moment are all counted
  await User.updateOne(
    { _id: user._id },
    {
      $inc: {
        "gameStats.totalScore": attempt.score,
        "gameStats.totalQuestions": 1,
        "gameStats.correctAnswers": attempt.isCorrect ? 1 : 0,
        "gameStats.gamesPlayed": session.count === 1 ? 1 : 0,
      },
      $max: { "gameStats.highestScore": session.total },
      $set: { "gameStats.lastGameDate": new Date() },
    },
  );
  await User.updateOne(
    { _id: user._id, "gameStats.gamesPlayed": { $gt: 0 } },
    [
      {
        $set: {
          "gameStats.averageScore": {
            $round: [{ $divide: ["$gameStats.totalScore", "$gameStats.gamesPlayed"] }],
          },
        },
      },
    ],
    { updatePipeline: true },
  );
}

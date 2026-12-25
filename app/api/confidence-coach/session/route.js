import { NextResponse } from "next/server";
import { ApiError, number, readJson, requireUser, route, text, longText } from "@/lib/api";
import { User } from "@/models/User";
import { ConfidenceCoachSession } from "@/models/ConfidenceCoachSession";

// The score is measured from the webcam and microphone in the browser,
// so the server can only check that it is in range.
export const POST = route(async (req) => {
    const user = await requireUser(req, { name: "coach-session", limit: 60 });
    const body = await readJson(req);
    const score = number(body.score, "score", { min: 0, max: 10 });
    const timeTaken = number(body.timeTaken, "timeTaken", { min: 0, max: 4 * 60 * 60 });

    try {
        await ConfidenceCoachSession.create({
            userId: user._id,
            sessionId: text(body.sessionId, "sessionId", { max: 100 }),
            question: text(body.question, "question", { max: 1000 }),
            userAnswer: text(longText(body.userAnswer, 20000), "userAnswer", { max: 20000 }),
            score,
            timeTaken,
            scenario: text(body.scenario, "scenario", { max: 100, required: false }) || undefined,
            difficulty: text(body.difficulty, "difficulty", { max: 30, required: false }) || undefined,
            metrics: body.metrics || {},
            meta: body.meta || {},
        });
    } catch (error) {
        if (error.code === 11000) throw new ApiError(409, "This session was already saved");
        throw error;
    }

    // One atomic update, so two sessions saved together both count
    const count = { $ifNull: ["$confidenceCoachStats.sessionsCompleted", 0] };
    const average = { $ifNull: ["$confidenceCoachStats.averageScore", 0] };
    const minutes = { $ifNull: ["$confidenceCoachStats.voiceTrainingMinutes", 0] };
    const updated = await User.findOneAndUpdate(
        { _id: user._id },
        [
            {
                $set: {
                    confidenceCoachStats: {
                        averageScore: {
                            $round: [
                                { $divide: [{ $add: [{ $multiply: [average, count] }, score] }, { $add: [count, 1] }] },
                                1,
                            ],
                        },
                        sessionsCompleted: { $add: [count, 1] },
                        voiceTrainingMinutes: { $add: [minutes, timeTaken / 60] },
                        lastSessionDate: "$$NOW",
                    },
                },
            },
        ],
        { returnDocument: "after", updatePipeline: true }
    );

    return NextResponse.json({ success: true, stats: updated.confidenceCoachStats });
});

export const GET = route(async (req) => {
    const user = await requireUser(req);
    const sessionId = text(new URL(req.url).searchParams.get("sessionId"), "sessionId", { max: 100 });

    const session = await ConfidenceCoachSession.findOne({ userId: user._id, sessionId }).lean();
    if (!session) throw new ApiError(404, "Session not found");

    return NextResponse.json({ success: true, session });
});

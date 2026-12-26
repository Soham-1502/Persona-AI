import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { authenticateAndRead } from "@/lib/auth";
import { chatsUsed, dayOf, getStreak, periodDays, periodStart, startOfDay } from "@/lib/activity";
import UserAttempt from "@/models/UserAttempt";
import ActiveQuizSession from "@/models/ActiveQuizSession";
import { ConfidenceCoachSession } from "@/models/ConfidenceCoachSession";

const buildDateFilter = (start) => ({
    timestamp: { $gte: start }
});

const buildPrevDateFilter = (start, end) => ({
    timestamp: { $gte: start, $lt: end }
});

const score = (answers) => {
    // Mentor chats have no right or wrong answers, so they are left out
    const scored = answers.filter((s) => s.module !== 'socialMentor');
    if (!scored.length) return null;
    return Math.round((scored.filter((s) => s.isCorrect).length / scored.length) * 100);
};

// One row per session, dated by its last activity in the period
const toSessions = (answers) => {
    const sessions = new Map();
    for (const { module, sessionId, timestamp } of answers) {
        const key = `${module}:${sessionId}`;
        if (!sessions.has(key) || sessions.get(key).timestamp < timestamp) {
            sessions.set(key, { sessionId, module, timestamp, date: dayOf(timestamp) });
        }
    }
    return [...sessions.values()];
};

export const GET = route(async (request) => {
        const range = new URL(request.url).searchParams.get('range') || 'last7';

        // The current period ends now. The previous one has the same length and ends where it starts.
        const days = periodDays(range);
        const currentStart = periodStart(range);
        const prevEnd = currentStart;
        const prevStart = startOfDay(2 * days - 1);

        // --- Fetch all queries in parallel ---
        const [user, [
            currentAttemptsRaw,
            previousAttemptsRaw,
            activeSessions,
            aggregatedData,
            currentMentorSessionsRaw,
            previousMentorSessionsRaw,
            confidenceCoachSessionsRaw,
            previousCoachSessionsRaw,
            streak,
            statsAgg
        ]] = await authenticateAndRead(request, (userId) => {
            const baseFilter = { userId };
            return Promise.all([
                // Current period attempts
                UserAttempt.find({ ...baseFilter, ...buildDateFilter(currentStart) })
                    .select('_id timestamp gameType isCorrect timeTaken sessionId moduleId')
                    .sort({ timestamp: -1 })
                    .lean(),

                // Previous period attempts
                UserAttempt.find({ ...baseFilter, ...buildPrevDateFilter(prevStart, prevEnd) })
                    .select('_id timestamp gameType isCorrect timeTaken sessionId moduleId')
                    .sort({ timestamp: -1 })
                    .lean(),

                // Unfinished quiz and unfinished lesson (if any)
                ActiveQuizSession.find({ userId }).select('-questions -chatHistory').lean(),

                UserAttempt.aggregate([
                    { $match: baseFilter },
                    {
                        $facet: {
                            sessionData: [
                                {
                                    $group: {
                                        _id: '$sessionId',
                                        sessionCorrect: { $sum: { $cond: ['$isCorrect', 1, 0] } },
                                        sessionCount: { $sum: 1 },
                                        lastTimestamp: { $max: '$timestamp' },
                                        moduleId: { $first: '$moduleId' }
                                    }
                                },
                                { $sort: { lastTimestamp: -1 } },
                                { $limit: 1 }
                            ]
                        }
                    }
                ]),

                // Social Mentor chats used in each period
                chatsUsed(userId, currentStart),
                chatsUsed(userId, prevStart, prevEnd),

                // All Confidence Coach Sessions in range
                ConfidenceCoachSession.find({ userId, completedAt: { $gte: currentStart } })
                    .select('sessionId question score completedAt')
                    .sort({ completedAt: -1 }).lean(),

                // Previous Confidence Coach sessions
                ConfidenceCoachSession.find({ userId, completedAt: { $gte: prevStart, $lt: prevEnd } })
                    .select('sessionId score completedAt')
                    .lean(),

                getStreak(userId),

                UserAttempt.aggregate([
                    { $match: { userId: userId, moduleId: 'inQuizzo', timestamp: { $gte: currentStart } } },
                    {
                        $group: {
                            _id: "$sessionId",
                            sessionScore: { $sum: "$score" },
                            sessionCorrect: { $sum: { $cond: ["$isCorrect", 1, 0] } },
                            sessionCount: { $sum: 1 }
                        }
                    },
                    {
                        $group: {
                            _id: null,
                            count: { $sum: "$sessionCount" },
                            correct: { $sum: "$sessionCorrect" },
                            totalScore: { $sum: "$sessionScore" },
                            totalSessions: { $sum: 1 }
                        }
                    }
                ]),
            ]);
        });

        const activeSession = activeSessions.find((s) => s.moduleId === 'inQuizzo');
        const activeLesson = activeSessions.find((s) => s.moduleId === 'microLearning');

        const mapAttempt = (a) => ({
            ...a,
            module: a.moduleId || 'inQuizzo'
        });

        const mapChatSession = (c) => ({
            timestamp: c.lastUsed,
            module: 'socialMentor',
            sessionId: c.sessionId
        });

        const mapCoachSession = (s) => ({
            timestamp: s.completedAt,
            module: 'confidenceCoach',
            sessionId: s.sessionId || String(s._id),
            isCorrect: s.score >= 5 // For baseline metric mapping
        });

        // Every answer, which the score needs
        const currentAnswers = [
            ...currentAttemptsRaw.map(mapAttempt),
            ...currentMentorSessionsRaw.map(mapChatSession),
            ...confidenceCoachSessionsRaw.map(mapCoachSession)
        ];
        const previousAnswers = [
            ...previousAttemptsRaw.map(mapAttempt),
            ...previousMentorSessionsRaw.map(mapChatSession),
            ...previousCoachSessionsRaw.map(mapCoachSession)
        ];

        const currentSessions = toSessions(currentAnswers);
        const previousSessions = toSessions(previousAnswers);
        const totalSessions = currentSessions.length;
        const prevTotalSessions = previousSessions.length;

        const quizzes = (sessions) => sessions.filter((s) => s.module === 'inQuizzo').length;
        const voiceQuizCount = quizzes(currentSessions);
        const prevVoiceQuizCount = quizzes(previousSessions);

        const aggResult = aggregatedData[0] || {};
        const currentStreak = streak.current;

        // null means there is nothing to score yet
        const confidenceScore = score(currentAnswers);
        const prevConfidenceScore = score(previousAnswers);

        const rangeData = statsAgg[0] || { count: 0, correct: 0, totalScore: 0, totalSessions: 0 };
        const rangeCount = rangeData.count;
        const rangeCorrect = rangeData.correct;
        const rangeScore = rangeData.totalScore;

        const accuracyProgress = rangeCount > 0
            ? Math.round((rangeCorrect / rangeCount) * 100)
            : 0;

        const questionsProgress = Math.min(100, Math.round((rangeCount / 100) * 100));

        // Cap the visual progress bar for score at an arbitrary value (e.g. 5000), but show exact score in label
        const scoreProgress = Math.min(100, Math.round((rangeScore / 5000) * 100));

        // Social Mentor session count logic
        let smCount = 0;
        if (currentMentorSessionsRaw) {
            const uniqueSmIds = new Set(currentMentorSessionsRaw.map(s => s.sessionId).filter(Boolean));
            smCount = uniqueSmIds.size;
        }

        // Last completed session logic
        const lastSessionRaw = aggResult.sessionData?.[0];
        const lastCompletedSessionData = lastSessionRaw ? {
            sessionId: lastSessionRaw._id,
            title: lastSessionRaw.moduleId?.toLowerCase() === 'microlearning' ? 'Micro-Learning Review' : 'Quiz Review',
            progress: 100,
            lastTimestamp: lastSessionRaw.lastTimestamp
        } : null;

        // --- Tags for Main Metric Cards ---
        const questsTag = days === 1 ? "Today" : `Last ${days} Days`;
        const accuracyTag = questsTag;

        return NextResponse.json({
            success: true,
            currentSessions,
            voiceQuizCount,
            prevVoiceQuizCount,
            currentStreak,
            confidenceScore,
            prevConfidenceScore,
            totalSessions,
            prevTotalSessions,
            moduleProgress: {
                activeSession: activeSession ? {
                    id: activeSession._id,
                    sessionId: activeSession.sessionId,
                    title: activeSession.title || (activeSession.config?.domain ? 'Subject Quiz' : 'Random Quiz'),
                    isRandom: !activeSession.config?.domain,
                    progress: activeSession.questionsAnswered || 0,
                } : null,
                activeLesson: activeLesson ? {
                    id: activeLesson._id,
                    sessionId: activeLesson.sessionId,
                    title: activeLesson.title || 'Micro-Learning',
                    stage: activeLesson.quizState?.stage || null,
                    videoId: activeLesson.quizState?.videoId || null,
                    playlistId: activeLesson.quizState?.playlistId || null,
                } : null,
                lastCompletedSession: lastCompletedSessionData,
                confidenceCoachSessionsList: confidenceCoachSessionsRaw || [],
                accuracyProgress,
                questionsProgress,
                scoreProgress,
                socialMentorSessionsVal: smCount,
                socialMentorSessionsProgress: Math.min(100, Math.round((smCount / 20) * 100)), // arbitrary cap
                confidenceCoachScore: user.confidenceCoachStats?.averageScore || 0,
                confidenceCoachSessions: user.confidenceCoachStats?.sessionsCompleted || 0,
                // Display labels for the UI
                accuracyLabel: `${accuracyProgress}%`,
                questionsLabel: `${rangeCount}`,
                scoreLabel: `${rangeScore}`,
                socialMentorSessionsLabel: `${smCount} Sessions`,
                confidenceCoachScoreLabel: `${user.confidenceCoachStats?.averageScore || 0}/10 Avg`,
                confidenceCoachSessionsLabel: `${user.confidenceCoachStats?.sessionsCompleted || 0} Sessions`,
                // Legacy support
                accuracy: accuracyProgress,
                logic: accuracyProgress
            },
            stats: {
                questsAnswered: rangeCount,
                accuracyRate: accuracyProgress,
                questsChangeTag: questsTag,
                accuracyTag: accuracyTag,
                totalXP: user.gameStats?.totalScore || 0,
                rank: user.gameStats?.rank || "Explorer",
                lessonsCompleted: rangeData.totalSessions || 0
            }
        });
});

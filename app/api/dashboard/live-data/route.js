import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { authenticateAndRead } from "@/lib/auth";
import { dayOf, getStreak, startOfDay } from "@/lib/activity";
import UserAttempt from "@/models/UserAttempt";
import ActiveQuizSession from "@/models/ActiveQuizSession";
import ChatSession from "@/models/chatSession.model";
import { ConfidenceCoachSession } from "@/models/ConfidenceCoachSession";

const buildDateFilter = (start) => ({
    timestamp: { $gte: start }
});

const buildPrevDateFilter = (start, end) => ({
    timestamp: { $gte: start, $lt: end }
});

const buildChatDateFilter = (start) => ({
    updatedAt: { $gte: start }
});

const buildChatPrevDateFilter = (start, end) => ({
    updatedAt: { $gte: start, $lt: end }
});

const score = (sessions) => {
    // Mentor chats have no right or wrong answers, so they are left out
    const scored = sessions.filter((s) => s.module !== 'socialMentor');
    if (!scored.length) return null;
    return Math.round((scored.filter((s) => s.isCorrect).length / scored.length) * 100);
};

export const GET = route(async (request) => {
        const range = new URL(request.url).searchParams.get('range') || 'last7';

        // The current period ends now. The previous one has the same length and ends where it starts.
        const days = range === 'last30' ? 30 : range === 'today' ? 1 : 7;
        const currentStart = startOfDay(days - 1);
        const prevEnd = currentStart;
        const prevStart = startOfDay(2 * days - 1);

        // --- Robust Statistics Aggregation (Range source of truth matching InQuizzo page) ---
        let statsStart = new Date();
        if (range === 'today') {
            statsStart.setHours(statsStart.getHours() - 24);
        } else if (range === 'last30') {
            statsStart.setDate(statsStart.getDate() - 30);
        } else {
            statsStart.setDate(statsStart.getDate() - 7);
        }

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

                // Current Social Mentor sessions
                ChatSession.find({ ...baseFilter, ...buildChatDateFilter(currentStart) })
                    .select('_id updatedAt sessionId')
                    .lean(),

                // Previous Social Mentor sessions
                ChatSession.find({ ...baseFilter, ...buildChatPrevDateFilter(prevStart, prevEnd) })
                    .select('_id updatedAt sessionId')
                    .lean(),
                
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
                    { $match: { userId: userId, moduleId: 'inQuizzo', timestamp: { $gte: statsStart } } },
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
            date: dayOf(a.timestamp),
            module: a.moduleId || 'inQuizzo',
            isVoiceQuiz: a.gameType === 'voice'
        });

        const mapChatSession = (c) => ({
            _id: c._id,
            timestamp: c.updatedAt,
            date: dayOf(c.updatedAt),
            module: 'socialMentor',
            sessionId: c.sessionId,
            isCorrect: false, // Not applicable for mentors
            isVoiceQuiz: false
        });

        const mapCoachSession = (s) => ({
            _id: s._id,
            timestamp: s.completedAt,
            date: dayOf(s.completedAt),
            module: 'confidenceCoach',
            sessionId: s.sessionId || s._id,
            isCorrect: s.score >= 5 ? true : false, // For baseline metric mapping
            isVoiceQuiz: true
        });

        const currentSessions = [
            ...currentAttemptsRaw.map(mapAttempt),
            ...(currentMentorSessionsRaw || []).map(mapChatSession),
            ...(confidenceCoachSessionsRaw || []).map(mapCoachSession)
        ];

        const previousSessions = [
            ...previousAttemptsRaw.map(mapAttempt),
            ...(previousMentorSessionsRaw || []).map(mapChatSession),
            ...previousCoachSessionsRaw.map(mapCoachSession)
        ];

        // --- Compatibility Mapping ---
        const currentUniqueSessionIds = new Set([
            ...currentAttemptsRaw.map(s => s.sessionId),
            ...(currentMentorSessionsRaw || []).map(s => s.sessionId),
            ...confidenceCoachSessionsRaw.map(s => s.sessionId)
        ].filter(Boolean));

        const previousUniqueSessionIds = new Set([
            ...previousAttemptsRaw.map(s => s.sessionId),
            ...(previousMentorSessionsRaw || []).map(s => s.sessionId),
            ...previousCoachSessionsRaw.map(s => s.sessionId)
        ].filter(Boolean));

        const totalSessions = currentUniqueSessionIds.size;
        const prevTotalSessions = previousUniqueSessionIds.size;

        const voiceQuizCount = currentSessions.filter(s => s.isVoiceQuiz && s.module === 'inQuizzo').length;
        const prevVoiceQuizCount = previousSessions.filter(s => s.isVoiceQuiz && s.module === 'inQuizzo').length;

        const aggResult = aggregatedData[0] || {};
        const currentStreak = streak.current;

        // null means there is nothing to score yet
        const confidenceScore = score(currentSessions);
        const prevConfidenceScore = score(previousSessions);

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
        let questsTag = "";
        let accuracyTag = "";

        if (range === 'today') {
            questsTag = "Today";
            accuracyTag = "Today";
        } else if (range === 'last7') {
            questsTag = "Last 7 Days";
            accuracyTag = "Last 7 Days";
        } else {
            questsTag = "Last 30 Days";
            accuracyTag = "Last 30 Days";
        }

        return NextResponse.json({
            success: true,
            currentSessions,
            previousSessions,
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
                questionsLabel: `${questionsProgress}%`,
                scoreLabel: `${scoreProgress}%`,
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

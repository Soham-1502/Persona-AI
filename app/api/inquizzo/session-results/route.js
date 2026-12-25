import { NextResponse } from 'next/server';
import { ApiError, requireUser, route, text } from '@/lib/api';
import UserAttempt from '@/models/UserAttempt';

export const GET = route(async (req) => {
    const user = await requireUser(req);
    const sessionId = text(new URL(req.url).searchParams.get('sessionId'), 'Session ID', { max: 100 });

    const attempts = await UserAttempt.find({ sessionId, userId: user._id });
    if (attempts.length === 0) throw new ApiError(404, 'Session not found');

    return NextResponse.json({
        sessionId,
        totalQuestions: attempts.length,
        totalScore: attempts.reduce((sum, a) => sum + (a.score || 0), 0),
        correctCount: attempts.filter(a => a.isCorrect).length,
        timestamp: attempts[0].timestamp
    });
});

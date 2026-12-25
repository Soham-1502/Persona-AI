import { NextResponse } from 'next/server';
import { requireUser, readJson, route, text } from '@/lib/api';
import ActiveQuizSession from '@/models/ActiveQuizSession';

export const GET = route(async (req) => {
    const user = await requireUser(req);
    const session = await ActiveQuizSession
        .findOne({ userId: user._id, moduleId: 'microLearning' })
        .lean();
    return NextResponse.json({ session });
});

export const POST = route(async (req) => {
    const user = await requireUser(req);

    const body = await readJson(req);
    const { gameType, questions, questionsAnswered, quizState } = body;
    const sessionId = text(body.sessionId, 'sessionId', { max: 100, required: false });
    const title = body.title === undefined ? undefined : text(body.title, 'title', { max: 300, required: false });

    // Find existing session for this user (one per user)
    let session = await ActiveQuizSession.findOne({ userId: user._id });

    if (session) {
        // Check if videoId changed – if so, clear stale questions
        const currentVideoId = session.quizState?.videoId;
        const newVideoId = quizState?.videoId;
        if (newVideoId && currentVideoId && newVideoId !== currentVideoId) {
            session.questions = [];
            session.questionsAnswered = 0;
        }

        // Update existing
        session.moduleId = 'microLearning';
        session.sessionId = sessionId || session.sessionId;
        if (gameType) session.gameType = gameType;
        if (title !== undefined) session.title = title;
        if (questions) session.questions = questions;
        if (questionsAnswered !== undefined) session.questionsAnswered = questionsAnswered;
        if (quizState !== undefined) session.quizState = quizState;
        session.lastUpdated = new Date();
        await session.save();
    } else {
        // Create new
        session = new ActiveQuizSession({
            userId: user._id,
            sessionId: sessionId || `ml_${Date.now()}`,
            moduleId: 'microLearning',
            gameType: gameType || 'mcq',
            title: title || '',
            questions: questions || [],
            questionsAnswered: questionsAnswered || 0,
            quizState: quizState || {},
            lastUpdated: new Date(),
        });
        await session.save();
    }

    return NextResponse.json({ ok: true, sessionId: session.sessionId });
});

export const DELETE = route(async (req) => {
    const user = await requireUser(req);
    await ActiveQuizSession.deleteOne({ userId: user._id });
    return NextResponse.json({ message: 'Session deleted' });
});

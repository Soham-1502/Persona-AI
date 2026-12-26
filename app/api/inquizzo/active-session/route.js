import { NextResponse } from 'next/server';
import { requireUser, readJson, route, text } from '@/lib/api';
import ActiveQuizSession from '@/models/ActiveQuizSession';

const ALLOWED = ['gameType', 'config', 'questionsAnswered', 'correctCount', 'totalScore', 'chatHistory'];

export const GET = route(async (req) => {
    const user = await requireUser(req);
    const session = await ActiveQuizSession.findOne({ userId: user._id, moduleId: 'inQuizzo' });
    return NextResponse.json({ session });
});

export const POST = route(async (req) => {
    const user = await requireUser(req);
    const body = await readJson(req);

    // Only known fields, so the request cannot change the owner or add update operators
    const update = Object.fromEntries(ALLOWED.filter((key) => key in body).map((key) => [key, body[key]]));
    const session = await ActiveQuizSession.findOneAndUpdate(
        { userId: user._id, moduleId: 'inQuizzo' },
        {
            $set: {
                ...update,
                sessionId: text(body.sessionId, 'sessionId', { max: 100 }),
                title: '',
                lastUpdated: new Date(),
            },
        },
        { upsert: true, returnDocument: "after", runValidators: true }
    );

    return NextResponse.json({ session });
});

export const DELETE = route(async (req) => {
    const user = await requireUser(req);
    await ActiveQuizSession.deleteOne({ userId: user._id, moduleId: 'inQuizzo' });
    return NextResponse.json({ message: 'Session deleted' });
});

import ChatSession from '@/models/chatSession.model';
import { NextResponse } from 'next/server';
import { ApiError, readJson, requireUser, route, text } from '@/lib/api';

// Toggle archive status of a session
export const PATCH = route(async (req) => {
    const user = await requireUser(req);
    const body = await readJson(req);
    const sessionId = text(body.sessionId, 'sessionId', { max: 100 });

    const session = await ChatSession.findOneAndUpdate(
        { sessionId, userId: user._id },
        { $set: { isArchived: body.isArchived === true } },
        { returnDocument: "after" }
    );
    if (!session) throw new ApiError(404, 'Session not found');

    return NextResponse.json({ success: true, data: session });
});

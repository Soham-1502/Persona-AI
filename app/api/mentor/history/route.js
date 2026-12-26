import ChatSession from '@/models/chatSession.model';
import { NextResponse } from 'next/server';
import { ApiError, readJson, requireUser, route, text } from '@/lib/api';
import User from '@/models/User';
import { timeZoneOf } from '@/lib/activity';
import { eraseChat } from '@/lib/erase-chats';

const MAX_MESSAGES = 1000;
const MAX_MESSAGE_LENGTH = 20000;

// Get user-specific chat history sessions
export const GET = route(async (req) => {
    const user = await requireUser(req);
    const sessions = await ChatSession.find({
        userId: user._id,
        isDeleted: { $ne: true }
    }).sort({ updatedAt: -1 });

    return NextResponse.json({ success: true, data: sessions });
});

// Create or update a session
export const POST = route(async (req) => {
    const user = await requireUser(req);
    const body = await readJson(req);
    const sessionId = text(body.sessionId, 'sessionId', { max: 100 });

    if (!Array.isArray(body.messages)) {
        throw new ApiError(400, 'Invalid messages');
    }
    const messages = body.messages
        .slice(-MAX_MESSAGES) // a very long chat keeps its newest messages
        .filter(m => ['user', 'ai'].includes(m?.role) && typeof m.text === 'string')
        .map(m => ({
            id: String(m.id ?? ''),
            role: m.role,
            text: m.text.slice(0, MAX_MESSAGE_LENGTH),
            timestamp: new Date(m.timestamp).getTime() ? new Date(m.timestamp) : new Date(),
        }));

    // Without a title, use the first words of the first user message
    const firstUserText = messages.find(m => m.role === 'user')?.text;
    const title = text(body.title, 'title', { max: 200, required: false })
        || (firstUserText ? firstUserText.split(' ').slice(0, 5).join(' ') + '...' : 'New Conversation');

    // Upsert with userId, so only the user's own session can change
    const now = new Date();
    let result;
    try {
        result = await ChatSession.findOneAndUpdate(
            { sessionId, userId: user._id, isDeleted: { $ne: true } },
            { $set: { title, messages, updatedAt: now } },
            { returnDocument: "after", upsert: true, includeResultMetadata: true }
        );
    } catch (error) {
        if (error.code !== 11000) throw error;
        // The ID is taken: by this user's deleted chat, or by someone else's chat
        if (await ChatSession.exists({ sessionId, userId: user._id, isDeleted: true })) {
            throw new ApiError(410, 'This conversation was deleted.');
        }
        throw new ApiError(409, 'This conversation could not be saved.');
    }

    // Counted once per conversation, not once per message
    const isNew = !result.lastErrorObject?.updatedExisting;
    await User.updateOne(
        { _id: user._id },
        {
            $set: { 'mentorStats.lastSessionDate': now },
            $inc: { 'mentorStats.sessionsAttended': isNew ? 1 : 0 },
        }
    );

    return NextResponse.json({ success: true, data: result.value });
});

// Delete a session: its text is erased, see eraseChat()
export const DELETE = route(async (req) => {
    const user = await requireUser(req);
    const sessionId = text(new URL(req.url).searchParams.get('sessionId'), 'sessionId', { max: 100 });

    const session = await ChatSession.findOneAndUpdate(
        { sessionId, userId: user._id },
        eraseChat(await timeZoneOf(user._id)),
        { returnDocument: "after", updatePipeline: true, timestamps: false }
    );
    if (!session) throw new ApiError(404, 'Session not found');

    return NextResponse.json({ success: true, message: 'Session deleted' });
});

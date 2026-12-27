import ChatSession from '@/models/chatSession.model';
import { NextResponse } from 'next/server';
import { Types, isValidObjectId } from 'mongoose';
import { ApiError, readJson, requireUser, route, text } from '@/lib/api';
import User from '@/models/User';
import { timeZoneOf } from '@/lib/activity';
import { eraseChat } from '@/lib/erase-chats';
import { CHAT_SUMMARY } from '@/lib/chat-list';

const MAX_MESSAGES = 1000;
const MAX_MESSAGE_LENGTH = 20000;

const PAGE_SIZE = 30;

// The place after a chat in the list. The ID tells chats with the same time apart.
const cursorAfter = (chat) => `${chat.updatedAt.toISOString()}_${chat._id}`;

function afterCursor(cursor) {
    const [time, id] = cursor.split('_');
    const updatedAt = new Date(time);
    if (Number.isNaN(updatedAt.getTime()) || !isValidObjectId(id)) throw new ApiError(400, 'Invalid cursor');
    return { $or: [{ updatedAt: { $lt: updatedAt } }, { updatedAt, _id: { $lt: new Types.ObjectId(id) } }] };
}

// One full chat with ?sessionId, and otherwise a page of the list, newest first
export const GET = route(async (req) => {
    const user = await requireUser(req);
    const params = new URL(req.url).searchParams;
    const mine = { userId: user._id, isDeleted: { $ne: true } };

    if (params.has('sessionId')) {
        const sessionId = text(params.get('sessionId'), 'sessionId', { max: 100 });
        const session = await ChatSession.findOne({ ...mine, sessionId });
        if (!session) throw new ApiError(404, 'Session not found');
        return NextResponse.json({ success: true, data: session });
    }

    const filters = [{ ...mine, isArchived: params.get('archived') === 'true' ? true : { $ne: true } }];
    const search = text(params.get('q'), 'Search', { max: 100, required: false });
    if (search) {
        // Looked for as plain text, never used as a pattern
        const words = { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
        filters.push({ $or: [{ title: words }, { 'messages.text': words }] });
    }
    const cursor = text(params.get('cursor'), 'cursor', { max: 100, required: false });
    if (cursor) filters.push(afterCursor(cursor));

    const found = await ChatSession.aggregate([
        { $match: { $and: filters } },
        { $sort: { updatedAt: -1, _id: -1 } },
        { $limit: PAGE_SIZE + 1 }, // one more, to know whether this is the end
        { $project: CHAT_SUMMARY },
    ]);
    const page = found.slice(0, PAGE_SIZE);
    const nextCursor = found.length > PAGE_SIZE ? cursorAfter(page.at(-1)) : null;
    return NextResponse.json({ success: true, data: page.map(({ _id, ...chat }) => chat), nextCursor });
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
            { returnDocument: "after", upsert: true, includeResultMetadata: true, projection: CHAT_SUMMARY }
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

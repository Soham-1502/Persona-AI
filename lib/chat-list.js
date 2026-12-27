/** What a list of chats shows of each one: never its messages, only their number and a short preview. */
export const CHAT_SUMMARY = {
    sessionId: 1,
    title: 1,
    isArchived: 1,
    updatedAt: 1,
    messageCount: { $size: { $ifNull: ["$messages", []] } },
    // The start of the second message, the first thing the user wrote
    preview: {
        $substrCP: [{ $ifNull: [{ $let: { vars: { second: { $arrayElemAt: ["$messages", 1] } }, in: "$$second.text" } }, ""] }, 0, 120],
    },
};

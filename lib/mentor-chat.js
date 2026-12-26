// Older chats were saved with error texts in place of a reply
const OLD_ERROR = /^⚠️ /;

/** The real conversation: without error notes and empty replies. Only this is saved and sent to the AI. */
export function conversationOf(messages) {
  return messages.filter(
    (m) => !m.failed && m.text?.trim() && !(m.role === "ai" && OLD_ERROR.test(m.text)),
  );
}

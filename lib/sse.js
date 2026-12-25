/**
 * Yields each `data:` value of an event stream. Network chunks can end in the middle
 * of a line, or of one character, so the unfinished rest waits for the next chunk.
 */
export async function* readEvents(body) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let rest = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      rest += done ? decoder.decode() : decoder.decode(value, { stream: true });
      const lines = rest.split("\n");
      rest = done ? "" : lines.pop();
      for (const line of lines) {
        if (line.startsWith("data: ")) yield line.slice(6).trim();
      }
      if (done) return;
    }
  } finally {
    reader.releaseLock();
  }
}

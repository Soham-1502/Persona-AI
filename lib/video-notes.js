import { authFetch } from "@/lib/auth-client";

const URL = "/api/micro-learning/notes";
const OLD_KEY = "video-notes-"; // notes used to be kept only in the browser

async function call(url, method = "GET", body) {
  const res = await authFetch(url, {
    method,
    ...(body && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message);
  return data;
}

export const createNote = async (note) => (await call(URL, "POST", note)).note;
export const updateNote = (id, text) => call(`${URL}/${id}`, "PATCH", { text });
export const removeNote = (id) => call(`${URL}/${id}`, "DELETE");

export async function loadNotes(videoId) {
  // Old notes are only removed from this browser once the account has them
  await moveOldNotesToAccount().catch((error) => console.error("Old notes are still only in this browser:", error));
  return (await call(`${URL}?videoId=${encodeURIComponent(videoId)}`)).notes;
}

/** Copies notes from this browser to the account. Safe to run again after a failure. */
export async function moveOldNotesToAccount() {
  for (const key of Object.keys(localStorage).filter((k) => k.startsWith(OLD_KEY))) {
    for (const note of JSON.parse(localStorage.getItem(key)) || []) {
      if (!note.text?.trim()) continue;
      await createNote({
        videoId: key.slice(OLD_KEY.length),
        clientId: String(note.id),
        seconds: Number(note.seconds) || 0,
        text: note.text,
      });
    }
    localStorage.removeItem(key);
  }
}

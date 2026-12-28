"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { clock } from "@/lib/video-lesson";
import { exportPdf, exportWord } from "./export-notes";
import styles from "./video.module.css";

// A text being written is kept in this browser until the account has it
const keyOf = (videoId) => `ml_note_draft:${videoId}`;
const readDraft = (videoId) => {
  try {
    return JSON.parse(localStorage.getItem(keyOf(videoId)));
  } catch {
    return null;
  }
};
const keepDraft = (videoId, draft) => {
  try {
    if (draft?.text) localStorage.setItem(keyOf(videoId), JSON.stringify(draft));
    else localStorage.removeItem(keyOf(videoId));
  } catch { /* storage is off: the text stays on the page */ }
};

export default function Notes({ videoId, title, book, player, now, onSeek, fieldRef }) {
  const { notes, status, reload, add, edit, remove } = book;
  // { text, seconds, clientId }. The time stays at the moment writing began.
  const [draft, setDraft] = useState(() => readDraft(videoId));
  const [editing, setEditing] = useState(null); // { id, text }
  const [saving, setSaving] = useState(false);
  const [time, setTime] = useState(0);
  const latest = useRef(draft);

  // Before writing begins, the time beside the field follows the video
  useEffect(() => {
    if (draft) return;
    const timer = setInterval(() => setTime(Math.floor(now())), 500);
    return () => clearInterval(timer);
  }, [draft, now]);

  const write = (text) => {
    const next = text
      ? { seconds: latest.current?.seconds ?? now(), clientId: latest.current?.clientId ?? crypto.randomUUID(), text }
      : null;
    latest.current = next;
    setDraft(next);
    keepDraft(videoId, next);
  };

  const failed = (error) => toast.error(error.message || "Your note could not be saved. Please try again.");

  const save = async (event) => {
    event?.preventDefault();
    const written = latest.current;
    if (!written?.text.trim() || saving) return;
    setSaving(true);
    try {
      await add({ ...written, text: written.text.trim() });
      // Unless more was typed in the meantime
      if (latest.current === written) write("");
    } catch (error) {
      failed(error);
    } finally {
      setSaving(false);
    }
  };

  const saveEdit = async (event) => {
    event?.preventDefault();
    if (!editing?.text.trim() || saving) return;
    setSaving(true);
    try {
      await edit(editing.id, editing.text.trim());
      setEditing(null);
    } catch (error) {
      failed(error);
    } finally {
      setSaving(false);
    }
  };

  // Enter saves; Shift and Enter make a new line
  const isSave = (event) => event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing;

  return (
    <div>
      <form className={styles.write} onSubmit={save}>
        <label htmlFor="new-note">Note at {clock(draft?.seconds ?? time)}</label>
        <textarea
          id="new-note"
          ref={fieldRef}
          rows={3}
          maxLength={20000}
          placeholder="What do you want to remember?"
          value={draft?.text ?? ""}
          onChange={(event) => write(event.target.value)}
          onKeyDown={(event) => isSave(event) && save(event)}
        />
        <button type="submit" className={styles.ghost} disabled={!draft?.text.trim() || saving}>
          {saving && !editing ? "Saving…" : "Save note"}
        </button>
      </form>

      {status === "loading" && !notes.length && <p className={styles.quiet} role="status">Loading your notes…</p>}
      {status === "error" && (
        <p className={styles.quiet} role="alert">
          Your notes could not be loaded.{" "}
          <button type="button" className={styles.link} onClick={reload}>Try again</button>
        </p>
      )}
      {status === "ready" && !notes.length && <p className={styles.quiet}>No notes yet. Press N at any moment to write one.</p>}

      <ul className={styles.notes} aria-label="Your notes">
        {notes.map((note) => (
          <li key={note.id}>
            <button type="button" className={styles.stamp} onClick={() => onSeek(note.seconds)} disabled={!player} aria-label={`Play from ${clock(note.seconds)}`}>
              {clock(note.seconds)}
            </button>
            {editing?.id === note.id ? (
              <form className={styles.write} onSubmit={saveEdit}>
                <textarea
                  autoFocus
                  rows={3}
                  maxLength={20000}
                  aria-label="Edit note"
                  value={editing.text}
                  onChange={(event) => setEditing({ id: note.id, text: event.target.value })}
                  onKeyDown={(event) => isSave(event) && saveEdit(event)}
                />
                <span className={styles.noteActions}>
                  <button type="submit" className={styles.link} disabled={saving}>Save</button>
                  <button type="button" className={styles.link} onClick={() => setEditing(null)}>Cancel</button>
                </span>
              </form>
            ) : (
              <>
                <p>{note.text}</p>
                <span className={styles.noteActions}>
                  <button type="button" className={styles.link} onClick={() => setEditing({ id: note.id, text: note.text })}>Edit</button>
                  <button type="button" className={styles.link} onClick={() => remove(note.id).catch(() => toast.error("Your note could not be removed. Please try again."))}>
                    Remove
                  </button>
                </span>
              </>
            )}
          </li>
        ))}
      </ul>

      {notes.length > 0 && (
        <p className={styles.exports}>
          <button type="button" className={styles.link} onClick={() => exportPdf(notes, title || videoId)}>Save as PDF</button>
          <button type="button" className={styles.link} onClick={() => exportWord(notes, title || videoId)}>Save as Word</button>
        </p>
      )}
    </div>
  );
}

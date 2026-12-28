"use client";

import { useCallback, useEffect, useState } from "react";
import { createNote, loadNotes, removeNote, updateNote } from "@/lib/video-notes";

const inOrder = (notes) => [...notes].sort((a, b) => a.seconds - b.seconds);

/** One video's notes, shared by the list, the tab's number and the marks on the timeline. */
export function useNotes(videoId) {
  const [notes, setNotes] = useState([]);
  const [status, setStatus] = useState("loading"); // loading, ready or error
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    loadNotes(videoId)
      .then((loaded) => {
        if (!current) return;
        // A note written while the others were on their way is kept
        setNotes((held) => inOrder([...loaded, ...held.filter((note) => !loaded.some((other) => other.id === note.id))]));
        setStatus("ready");
      })
      .catch((error) => {
        console.error("Notes could not be loaded:", error);
        if (current) setStatus("error");
      });
    return () => {
      current = false;
    };
  }, [videoId, attempt]);

  const reload = useCallback(() => {
    setStatus("loading");
    setAttempt((n) => n + 1);
  }, []);

  // Each of these changes the list only once the account has the change
  const add = async (note) => {
    const saved = await createNote({ videoId, ...note });
    setNotes((held) => inOrder([...held.filter((other) => other.id !== saved.id), saved]));
  };
  const edit = async (id, text) => {
    await updateNote(id, text);
    setNotes((held) => held.map((note) => (note.id === id ? { ...note, text } : note)));
  };
  const remove = async (id) => {
    await removeNote(id);
    setNotes((held) => held.filter((note) => note.id !== id));
  };

  return { notes, status, reload, add, edit, remove };
}

"use client";

import { useEffect, useRef, useState } from "react";
import { authFetch } from "@/lib/auth-client";
import { resumeFrom } from "@/lib/video-lesson";

const URL = "/api/micro-learning/active-session";

/**
 * Goes on where this video was left, then keeps saving the place.
 * Returns where it went on from, or 0.
 */
export function useResume(player, { videoId, playlistId, title }) {
  const [from, setFrom] = useState(0);
  const lesson = useRef({ playlistId, title });
  useEffect(() => {
    lesson.current = { playlistId, title };
  });

  useEffect(() => {
    if (!player) return;
    let stopped = false;
    let session; // undefined until the server has answered
    let decided = false;
    let saved = 0;
    let saving = false;
    const sessionId = `ml_${videoId}_${Date.now()}`;

    // Read before the first save, which would overwrite it
    authFetch(URL)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => (session = data?.session ?? null))
      .catch(() => (session = null));

    const save = async (progress) => {
      saving = true;
      const name = lesson.current.title || "Micro-Learning Video";
      try {
        await authFetch(URL, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId,
            gameType: "mcq",
            moduleId: "microLearning",
            title: name,
            quizState: { stage: "video", videoId, playlistId: lesson.current.playlistId, progress, videoTitle: name },
          }),
        });
        saved = progress;
      } catch { /* saved the next time */ } finally {
        saving = false;
      }
    };

    let ticks = 0;
    const timer = setInterval(() => {
      const duration = player.getDuration?.() || 0;
      if (stopped || session === undefined || !duration) return;
      if (!decided) {
        decided = true;
        const at = resumeFrom(session, videoId, duration);
        if (at) {
          saved = at;
          setFrom(at);
          player.seekTo(at, true);
        }
        return;
      }
      // Every 5 seconds, and only when the time has changed
      const at = Math.round(player.getCurrentTime?.() || 0);
      if (++ticks % 10 === 0 && at !== saved && !saving) save(at);
    }, 500);

    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [player, videoId]);

  return from;
}

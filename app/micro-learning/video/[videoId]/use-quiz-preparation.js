"use client";

import { useEffect, useRef, useState } from "react";
import { authFetch } from "@/lib/auth-client";

/**
 * Prepares the video's quiz while it plays: from 70% the transcript is asked for,
 * and once that is ready, the questions.
 */
export function useQuizPreparation(player, videoId) {
  // Transcript: not_started, asking, waiting (the server is still working), ready or error
  const hasAskedForTranscript = useRef(false);
  const [transcriptStatus, setTranscriptStatus] = useState("not_started");
  const hasSentToMCQ = useRef(false);
  const [mcqStatus, setMcqStatus] = useState("not_started");
  // Shown with a retry button when the transcript or the questions could not be made
  const [quizError, setQuizError] = useState("");
  // Answers that arrive after the page was left are ignored
  const current = useRef(true);
  useEffect(() => {
    current.current = true;
    return () => { current.current = false; };
  }, []);

  const retry = () => {
    // The timer below starts the failed step again within five seconds
    setQuizError("");
    if (transcriptStatus === "error") {
      hasAskedForTranscript.current = false;
      setTranscriptStatus("not_started");
    }
    if (mcqStatus === "error") {
      hasSentToMCQ.current = false;
      setMcqStatus("not_started");
    }
  };

  // While the server is turning the video's speech into text, ask how it is going every 10 seconds
  useEffect(() => {
    if (transcriptStatus !== "waiting") return;
    let stopped = false;
    let timer;
    const ask = async () => {
      let response;
      let data;
      try {
        response = await authFetch(`/api/micro-learning/generate-transcript?videoId=${encodeURIComponent(videoId)}`);
        data = await response.json();
      } catch { /* no connection: ask again */ }
      if (stopped) return;
      if (response && !response.ok) {
        setQuizError(data?.message || "Please try again.");
        setTranscriptStatus("error");
      } else if (data?.status === "ready") {
        setTranscriptStatus("ready");
      } else {
        timer = setTimeout(ask, 10000);
      }
    };
    timer = setTimeout(ask, 10000);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [transcriptStatus, videoId]);

  useEffect(() => {
    if (!player) return;
    const interval = setInterval(async () => {
      const currentTime = player.getCurrentTime?.() ?? 0;
      const duration = player.getDuration?.() ?? 0;
      if (!duration) return;

      if ((currentTime / duration) * 100 >= 70 && !hasAskedForTranscript.current && transcriptStatus === "not_started") {
        hasAskedForTranscript.current = true;
        setTranscriptStatus("asking");
        try {
          const response = await authFetch("/api/micro-learning/generate-transcript", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ videoId }),
          });
          const data = await response.json();
          if (!current.current) return;
          if (!response.ok) throw new Error(data.message);
          setTranscriptStatus(data.status === "ready" ? "ready" : "waiting");
        } catch (error) {
          if (!current.current) return;
          console.error("Transcript error:", error);
          setQuizError(error.message);
          setTranscriptStatus("error");
        }
      }

      if (transcriptStatus === "ready" && !hasSentToMCQ.current && mcqStatus === "not_started") {
        hasSentToMCQ.current = true;
        setMcqStatus("generating");
        // The server builds the quiz from its own copy of the transcript
        try {
          const response = await authFetch("/api/micro-learning/mcq", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ videoId }),
          });
          if (!response.ok) throw new Error((await response.json()).message);
          if (current.current) setMcqStatus("ready");
        } catch (error) {
          if (!current.current) return;
          console.error("MCQ generation error:", error);
          setQuizError(error.message);
          setMcqStatus("error");
        }
      }
    }, 5000);
    return () => clearInterval(interval);
  }, [player, videoId, transcriptStatus, mcqStatus]);

  const failed = transcriptStatus === "error" || mcqStatus === "error";
  const preparing = !failed && mcqStatus !== "ready" && transcriptStatus !== "not_started";
  return { ready: mcqStatus === "ready", preparing, failed, error: quizError, retry };
}

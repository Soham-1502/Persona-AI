"use client";

import { useEffect, useRef, useState } from "react";
import { createAnswerMic } from "./answer-mic";
import { ANSWER_SECONDS, useAnswerClock } from "./use-answer-clock";

const Recognition = () => window.SpeechRecognition || window.webkitSpeechRecognition;

/** The microphone and clock of the two voice quizzes. */
export function useAnswerMic({ onSubmit, onTimeUp }) {
  const [isListening, setListening] = useState(false);
  const [isPaused, setPaused] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [micError, setMicError] = useState("");
  const handlers = useRef({ onSubmit, onTimeUp });
  const mic = useRef(null);
  const clock = useAnswerClock(() => mic.current?.timeUp());
  const clockRef = useRef(clock);

  // The newest handlers, so that they see the newest score and history
  useEffect(() => {
    handlers.current = { onSubmit, onTimeUp };
    clockRef.current = clock;
  });

  const getMic = () => {
    mic.current ??= createAnswerMic({
      Recognition,
      clock: {
        start: () => clockRef.current.start(),
        pause: () => clockRef.current.pause(),
        reset: () => clockRef.current.reset(),
        secondsLeft: () => clockRef.current.secondsLeftNow(),
      },
      on: {
        listening: setListening,
        paused: setPaused,
        words: setTranscript,
        error: setMicError,
        submit: (text) => handlers.current.onSubmit(text),
        timeUp: (text) => handlers.current.onTimeUp(text),
      },
    });
    return mic.current;
  };

  // Leaving the page: dropped first, so that a half-spoken answer isn't sent
  useEffect(() => () => mic.current?.drop(), []);

  return {
    isListening,
    isPaused,
    transcript,
    setTranscript,
    micError,
    secondsLeft: clock.secondsLeft,
    timeTaken: () => ANSWER_SECONDS - clockRef.current.secondsLeftNow(),
    start: () => {
      setMicError("");
      getMic().start();
    },
    stop: () => getMic().stop(),
    /** An answer is being sent: the microphone is released. If sending fails, it can be sent again. */
    close: () => {
      getMic().drop();
      setPaused(true);
    },
    reset: () => {
      setMicError("");
      getMic().reset();
    },
  };
}

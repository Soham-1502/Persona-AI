import { createTranscript } from "./speech-transcript.js";

// Speaking for this long after the last words sends the answer
const SILENCE_MS = 3000;

/**
 * The microphone for one quiz answer, which can be stopped and resumed. It keeps the words said
 * so far and runs the clock only while the browser is really listening.
 *
 * `on` is told what happens: listening(boolean), paused(boolean), words(text), error(message),
 * submit(text) and timeUp(text).
 */
export function createAnswerMic({ Recognition, clock, on }) {
  const words = createTranscript({ filterNoise: false });
  let current = null; // the recognition, kept until it has ended
  let startAgain = false; // asked to resume while the last one was still ending
  let silence;

  const heard = () => [words.text, words.interim.trim()].filter(Boolean).join(" ");

  function end() {
    clearTimeout(silence);
    current = null;
    on.listening(false);
  }

  function timeUp() {
    const said = heard();
    drop();
    on.timeUp(said);
  }

  /** Throws the recognition away. Nothing more is heard from it. */
  function drop() {
    const run = current;
    startAgain = false;
    clock.pause();
    end();
    run?.recognition.abort();
  }

  function start() {
    if (current) {
      if (current.stopped || current.failed) startAgain = true;
      return;
    }
    if (clock.secondsLeft() === 0) return;
    words.endRun();
    const run = { recognition: new (Recognition())(), stopped: false, failed: false, before: words.text };
    const { recognition } = run;
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = "en-US";
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      if (current !== run || run.stopped) return;
      on.listening(true);
      clock.start();
    };
    recognition.onresult = (event) => {
      // Also after stopping: the last words arrive then
      if (current !== run) return;
      words.update(event.results);
      on.words(heard());
      if (run.stopped) return;
      clearTimeout(silence);
      silence = setTimeout(() => recognition.stop(), SILENCE_MS);
    };
    recognition.onerror = (event) => {
      if (current !== run || event.error === "no-speech" || event.error === "aborted") return;
      run.failed = true;
      clearTimeout(silence);
      on.listening(false);
      on.paused(true);
      on.error(event.error);
      if (clock.secondsLeft() === 0) timeUp();
      else clock.pause();
    };
    recognition.onend = () => {
      if (current !== run) return;
      clearTimeout(silence);
      words.endRun(); // words that were never confirmed are kept
      if (clock.secondsLeft() === 0 && !run.failed) return timeUp();

      if (run.stopped || run.failed) {
        end();
        on.words(words.text);
        if (startAgain) {
          startAgain = false;
          start();
        }
      } else if (words.text !== run.before) {
        // The browser stopped by itself after something new was said
        end();
        clock.pause();
        on.submit(words.text);
      } else {
        try {
          recognition.start();
        } catch {
          end();
          clock.pause();
          on.paused(true);
        }
      }
    };

    current = run;
    on.paused(false);
    try {
      recognition.start();
    } catch (error) {
      end();
      on.paused(true);
      on.error(error.name);
    }
  }

  return {
    start,
    drop,
    /** Stops listening and freezes the time. */
    stop() {
      startAgain = false;
      if (!current) return;
      if (clock.secondsLeft() === 0) return timeUp();
      current.stopped = true;
      clearTimeout(silence);
      clock.pause();
      on.listening(false);
      on.paused(true);
      current.recognition.stop();
    },
    /** A new question: no words, the full time. */
    reset() {
      drop();
      words.reset();
      clock.reset();
      on.paused(false);
      on.words("");
    },
    timeUp,
  };
}

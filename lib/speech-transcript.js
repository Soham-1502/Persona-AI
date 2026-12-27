/**
 * Collects what someone says while the browser's speech recognition runs.
 *
 * The browser ends the recognition by itself after a pause, and its results start from zero
 * when it is started again. Call endRun() each time it ends, so the earlier words are kept.
 */
export function createTranscript({ filterNoise = true } = {}) {
  let earlier = ""; // everything from the runs that have ended
  let confirmed = "";
  let interim = ""; // words the browser may still change

  const join = (...parts) => parts.map((part) => part.trim()).filter(Boolean).join(" ");

  return {
    /** Reads the full result list of the current run. */
    update(results) {
      const final = [];
      let pending = "";
      for (const result of Array.from(results)) {
        const { transcript, confidence } = result[0];
        if (!result.isFinal) pending += transcript;
        else if (!filterNoise || confidence > 0.05 || transcript.length > 5) final.push(transcript); // skips noise
      }
      confirmed = join(...final);
      interim = pending;
    },
    /** The recognition ended. Words that were never confirmed are kept too. */
    endRun() {
      earlier = join(earlier, confirmed, interim);
      confirmed = "";
      interim = "";
    },
    reset() {
      earlier = "";
      confirmed = "";
      interim = "";
    },
    get text() {
      return join(earlier, confirmed);
    },
    get interim() {
      return interim;
    },
  };
}

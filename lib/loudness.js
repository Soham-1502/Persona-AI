/**
 * How loud a microphone stream is, from 0 to 1, for drawing. The sound is only measured here:
 * it isn't kept or sent anywhere. Returns null where the browser can't measure.
 */
export function listenLoudness(stream) {
  try {
    const Context = window.AudioContext || window.webkitAudioContext;
    const context = new Context();
    context.resume().catch(() => {});
    const analyser = context.createAnalyser();
    analyser.fftSize = 512;
    context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);
    return {
      level() {
        if (context.state !== "running") return null;
        analyser.getByteTimeDomainData(samples);
        let sum = 0;
        for (const sample of samples) sum += ((sample - 128) / 128) ** 2;
        return Math.min(1, Math.sqrt(sum / samples.length) * 5);
      },
      close() {
        context.close().catch(() => {});
      },
    };
  } catch {
    return null;
  }
}

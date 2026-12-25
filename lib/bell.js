/** Plays a short two-tone bell for a new notification. Made in the browser, so no sound file is needed. */
export function playBell() {
  const context = new AudioContext();
  if (context.state === "suspended") {
    context.close(); // browsers allow no sound before the first click on the page
    return;
  }
  const now = context.currentTime;
  for (const [pitch, start] of [[880, 0], [1320, 0.15]]) {
    const tone = context.createOscillator();
    const volume = context.createGain();
    tone.frequency.value = pitch;
    volume.gain.setValueAtTime(0.0001, now + start);
    volume.gain.exponentialRampToValueAtTime(0.25, now + start + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.0001, now + start + 1);
    tone.connect(volume).connect(context.destination);
    tone.start(now + start);
    tone.stop(now + start + 1);
    if (start > 0) tone.onended = () => context.close();
  }
}

// The voice the lines are speaking in. Pages set it; <VoiceLines> glides to it.
let current = null;
const listeners = new Set();

export function setVoice(voice) {
  if (!voice || voice === current) return;
  current = voice;
  listeners.forEach((listen) => listen(voice));
}

export function onVoice(listen) {
  listeners.add(listen);
  if (current) listen(current);
  return () => listeners.delete(listen);
}

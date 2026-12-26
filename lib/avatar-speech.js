// Tells the 3D mentor what the mouth should do right now.
// The chat starts and stops the speech here, and the avatar asks for the mouth shape on every frame.
// It lives outside React, so talking does not redraw the page 60 times a second.

const CLOSED = { open: 0, wide: 0, round: 0, press: 0, teeth: 0 };

// Mouth shape and length (in letters) of the sounds, longest spellings first
const SOUNDS = [
    [/^(tion|sion)/, { open: 0.25, round: 0.5 }, 2],
    [/^(oo|ou|ow|qu)/, { open: 0.3, round: 1 }, 1.8],
    [/^(ee|ea|ai|ay|ie|ey)/, { open: 0.35, wide: 1 }, 1.8],
    [/^th/, { open: 0.25, teeth: 0.4 }, 1.2],
    [/^(sh|ch|ph|wh|ck|ng|gh)/, { open: 0.15, round: 0.5 }, 1.2],
    [/^a/, { open: 1, wide: 0.25 }, 1.5],
    [/^o/, { open: 0.7, round: 0.7 }, 1.5],
    [/^[iy]/, { open: 0.45, wide: 0.8 }, 1.2],
    [/^e\b/, { open: 0.15 }, 0.3],
    [/^e/, { open: 0.6, wide: 0.5 }, 1.2],
    [/^u/, { open: 0.5, round: 0.5 }, 1.2],
    [/^w/, { open: 0.15, round: 1 }, 1],
    [/^[mbp]/, { press: 1 }, 1],
    [/^[fv]/, { open: 0.1, teeth: 1 }, 1],
    [/^[jrx]/, { open: 0.25, round: 0.35 }, 0.9],
    [/^[a-z]/, { open: 0.28, wide: 0.25 }, 0.8],
    [/^[0-9]/, { open: 0.7, wide: 0.3 }, 4],
    [/^[.!?\n]/, {}, 6],
    [/^[,;:—–]/, {}, 3],
    [/^\s/, { open: 0.12 }, 0.6],
];

/** Turns a text into mouth shapes: [{ at, char, shape }], with `at` counted in letters. */
export function mouthShapes(text) {
    const lower = String(text).toLowerCase();
    const shapes = [];
    let at = 0;
    for (let i = 0; i < lower.length;) {
        const rest = lower.slice(i, i + 5);
        const sound = SOUNDS.find(([pattern]) => pattern.test(rest));
        if (!sound) { i++; continue; } // emoji, quotes, other alphabets
        shapes.push({ at, char: i, shape: { ...CLOSED, ...sound[1] } });
        at += sound[2];
        i += rest.match(sound[0])[0].length;
    }
    return { shapes, length: at };
}

function find(list, key, value) {
    let low = 0;
    let high = list.length - 1;
    while (low < high) {
        const middle = (low + high + 1) >> 1;
        if (list[middle][key] <= value) low = middle; else high = middle - 1;
    }
    return list[low];
}

const LETTERS_PER_SECOND = 15;
const STEPS_PER_SECOND = 60;

/** Loudness of a sound file, 60 values a second between 0 and 1. */
export function loudness(samples, sampleRate) {
    const size = Math.max(1, Math.round(sampleRate / STEPS_PER_SECOND));
    const steps = new Float32Array(Math.ceil(samples.length / size));
    for (let i = 0; i < steps.length; i++) {
        const end = Math.min(samples.length, (i + 1) * size);
        let sum = 0;
        for (let j = i * size; j < end; j++) sum += samples[j] * samples[j];
        steps[i] = Math.sqrt(sum / (end - i * size));
    }
    const loud = Float32Array.from(steps).sort()[Math.floor(steps.length * 0.92)] || 1;
    return steps.map((value) => Math.min(1, value / loud));
}

async function readLoudness(base64) {
    const bytes = Uint8Array.from(atob(base64), (letter) => letter.charCodeAt(0));
    const Context = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const sound = await new Context(1, 1, 22050).decodeAudioData(bytes.buffer);
    return loudness(sound.getChannelData(0), sound.sampleRate);
}

let speech = null; // what is being said now

const now = () => performance.now() / 1000;

export const avatarSpeech = {
    /** Speech by the browser. It gives no sound data, so the text decides and `word` keeps it in step. */
    startText(text, rate = 1) {
        const { shapes, length } = mouthShapes(text);
        speech = { shapes, length, speed: LETTERS_PER_SECOND * rate, from: 0, since: now() };
    },

    /** The browser says which letter it has reached. */
    word(char) {
        if (!speech || speech.audio || !speech.shapes.length) return;
        const { at } = find(speech.shapes, "char", char);
        const time = now();
        const passed = time - speech.since;
        // Learn how fast this voice really speaks
        if (passed > 0.15 && at > speech.from) {
            const measured = (at - speech.from) / passed;
            speech.speed += (Math.min(28, Math.max(7, measured)) - speech.speed) * 0.3;
        }
        speech.from = at;
        speech.since = time;
    },

    /** Speech from a sound file: the loudness opens the mouth, the text gives it its shape. */
    startAudio(audio, base64, text = "") {
        const { shapes, length } = mouthShapes(text);
        const current = { audio, shapes, length, loud: null };
        speech = current;
        readLoudness(base64).then((loud) => { current.loud = loud; }).catch(() => { /* the text alone is used */ });
    },

    stop() {
        speech = null;
    },

    get active() {
        return speech !== null;
    },

    /** Writes the mouth shape of this moment into `out`. */
    sample(out) {
        Object.assign(out, CLOSED);
        if (!speech) return out;

        if (speech.audio) {
            const { audio, loud, shapes, length } = speech;
            if (audio.paused || audio.ended) return out;
            const time = audio.currentTime;
            const total = audio.duration;
            const shape = shapes.length && total ? find(shapes, "at", (time / total) * length).shape : null;
            if (!loud) return shape ? Object.assign(out, shape) : out;
            const volume = loud[Math.min(loud.length - 1, Math.floor(time * STEPS_PER_SECOND))] ?? 0;
            out.open = volume * (shape ? 0.55 + 0.45 * shape.open : 0.85);
            out.wide = volume * (shape?.wide ?? 0.3);
            out.round = volume * (shape?.round ?? 0);
            out.teeth = (shape?.teeth ?? 0) * 0.7;
            out.press = (shape?.press ?? 0) * (1 - volume);
            return out;
        }

        const { shapes, length } = speech;
        if (!shapes.length) return out;
        let at = speech.from + (now() - speech.since) * speech.speed;
        // The estimate ended before the voice did: go on from the middle instead of freezing
        if (at > length) at = length > 20 ? length / 2 + ((at - length) % (length / 2)) : at % length;
        return Object.assign(out, find(shapes, "at", at).shape);
    },
};

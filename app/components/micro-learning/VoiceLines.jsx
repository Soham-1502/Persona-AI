'use client';

import { useEffect, useRef } from 'react';
import { useTheme } from 'next-themes';
import { onVoice } from './voice';

// Ten thin lines that move like a voice made visible. How they move is a few numbers,
// so one skill's voice can glide into the next. The colours and soft light follow the landing page.
const LINES = 10;
// Slow lines look the same at half the usual frame rate, and cost half as much
const DRAW_EVERY_MS = 30;
const SLOW_FRAME_MS = 24;
const FRAMES_TO_JUDGE = 24;
const GLIDE_MS = 700;
const KEYS = ['amp', 'freq', 'speed', 'sharp', 'spread', 'lag', 'ramp', 'rise', 'hump', 'hit', 'split', 'fan', 'lead', 'beat'];
const COLOURS = {
  dark: ['#9067c6', '#8d86c9', '#b9a7f0'],
  light: ['#9067c6', '#6b4b9e', '#8d86c9'],
};
// The soft light around a line: a wide, faint stroke under a thin, clear one
const STROKES = {
  dark: [[9, 0.09], [1.4, 0.72]],
  light: [[7, 0.05], [1.3, 0.7]],
};

const bump = (u, at, width) => Math.exp(-(((u - at) / width) ** 2));

/** The height of line i at u (0 left, 1 right), 0 at the bottom. `aspect` is width by height. */
function heightAt(voice, i, u, phase, aspect) {
  const { amp, freq, sharp, spread, lag, ramp, rise, hump, hit, split, fan, lead, beat } = voice;
  const n = i / (LINES - 1) - 0.5;
  const side = i < LINES / 2 ? -1 : 1;
  const follow = Math.abs(i - 4);
  const x = u * aspect;

  const envelope = (1 - ramp + ramp * (0.06 + 1.8 * u * u)) * (1 - beat + beat * 1.4 * Math.abs(Math.sin(x * 2.3 + 0.6)));
  let wave = Math.sin(x * freq + phase * (1 - split + split * side) + i * lag - follow * 0.4 * lead);
  if (sharp) wave = Math.sign(wave) * Math.abs(wave) ** (1 + sharp * 3);
  const offset = n * spread * (1 - fan + fan * (0.2 + 1.8 * u)) + side * split * 0.2 * (1 - 0.9 * bump(u, 0.7, 0.2));
  // One sharp hit that dies away
  const since = u - 0.64;
  const strike = hit && Math.sin(since * 62 + 1.6) * (since < 0 ? bump(u, 0.64, 0.022) : Math.exp(-since * 11));

  return 0.5 + offset + rise * (u - 0.55)
    + amp * envelope * wave * (1 - lead * 0.09 * follow)
    + hump * bump(u, 0.68, 0.065) * (1 - 0.6 * Math.abs(n))
    + hit * strike * (1 - 0.7 * Math.abs(n));
}

const toRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

function lineColours(hexColours) {
  const stops = hexColours.map(toRgb);
  return Array.from({ length: LINES }, (_, i) => {
    const place = Math.min(i / (LINES - 1), 0.9999) * (stops.length - 1);
    const from = stops[Math.floor(place)];
    const to = stops[Math.floor(place) + 1] ?? from;
    return from.map((value, c) => Math.round(value + (to[c] - value) * (place % 1))).join();
  });
}

/**
 * Fills its parent. Without graphics support the page simply keeps its plain background.
 *
 * `live` makes the lines answer to a voice: a ref that holds null while there is nothing to hear,
 * and the lines rest, or { level() } while recording. level() is the loudness from 0 to 1, or null
 * if it can't be measured, and the lines then just move.
 * `even` draws them equally clear from side to side, for a place with no words in front.
 */
export default function VoiceLines({ className, live, even }) {
  const canvasRef = useRef(null);
  const light = useTheme().resolvedTheme === 'light';

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas.getContext('2d');
    if (!context) return;

    const theme = light ? 'light' : 'dark';
    const colours = lineColours(COLOURS[theme]);
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Sharper on fine screens, coarser if the computer can't keep up. The last step leaves the glow out.
    const fine = window.matchMedia('(min-width: 700px)').matches ? Math.min(window.devicePixelRatio || 1, 1.5) : 1;
    const scales = [fine, 0.8, 0.6, 0.6];
    let paints = []; // each line's colour from left to right, faint where words stand
    let shown = null; // the numbers on screen
    let from = null;
    let target = null;
    let glideStart = 0;
    let phase = 1.3;
    let quality = 0;
    let frame = 0;
    let last = 0;
    let frames = 0;
    let slowFrames = 0;
    let drawn = 0;
    let scrolled = -Infinity;
    // The page gets ready first; the lines start moving a moment later
    const moveFrom = performance.now() + (live ? 0 : 900);
    let loud = 0; // smoothed loudness of the voice being heard
    let gain = 1; // how much higher or lower than usual the lines are
    let heard = false; // whether the last drawing answered to a voice

    const draw = () => {
      const { width, height } = canvas;
      context.clearRect(0, 0, width, height);
      if (!shown) return;
      // While a voice is heard even the flattest one has to show it
      const lines = heard ? { ...shown, amp: Math.max(shown.amp, 0.07) * gain, hump: shown.hump * gain, hit: shown.hit * gain } : shown;
      const scale = scales[quality];
      const points = Math.min(200, Math.max(90, Math.round(width / scale / 6)));
      const strokes = quality === scales.length - 1 ? STROKES[theme].slice(1) : STROKES[theme];
      // Where lines cross, their light adds up in the dark and their ink in the light
      context.globalCompositeOperation = light ? 'source-over' : 'lighter';
      context.lineJoin = 'round';
      for (let i = 0; i < LINES; i++) {
        const path = new Path2D();
        for (let p = 0; p <= points; p++) {
          const u = p / points;
          const y = (1 - heightAt(lines, i, u, phase, width / height)) * height;
          if (p) path.lineTo(u * width, y);
          else path.moveTo(0, y);
        }
        // With one line in the lead, it is drawn stronger and the others fainter
        const leader = i === 4 ? shown.lead : 0;
        const weight = i === 4 ? 1 + shown.lead * 0.4 : 1 - shown.lead * 0.55;
        context.strokeStyle = paints[i];
        for (const [size, alpha] of strokes) {
          context.lineWidth = size * scale * (1 + leader);
          context.globalAlpha = Math.min(1, alpha * weight);
          context.stroke(path);
        }
      }
    };

    const resize = () => {
      const narrow = canvas.clientWidth < 700;
      canvas.width = Math.max(1, Math.round(canvas.clientWidth * scales[quality]));
      canvas.height = Math.max(1, Math.round(canvas.clientHeight * scales[quality]));
      const [behind, all] = even ? [0.85, 0.85] : narrow ? [0.25, 0.55] : [0.07, 1];
      paints = colours.map((colour) => {
        const paint = context.createLinearGradient(0, 0, canvas.width, 0);
        paint.addColorStop(0, `rgba(${colour},${behind})`);
        paint.addColorStop(0.28, `rgba(${colour},${behind})`);
        paint.addColorStop(0.76, `rgba(${colour},${all})`);
        return paint;
      });
      draw();
    };

    const glide = (now) => {
      if (!from) return;
      const t = Math.min(1, (now - glideStart) / GLIDE_MS);
      const eased = t * t * (3 - 2 * t);
      shown = Object.fromEntries(KEYS.map((key) => [key, from[key] + (target[key] - from[key]) * eased]));
      if (t === 1) from = null;
    };

    const loop = (now) => {
      frame = requestAnimationFrame(loop);
      const elapsed = last ? now - last : 0;
      last = now;
      if (elapsed && elapsed < 500) {
        if (elapsed > SLOW_FRAME_MS) slowFrames++;
        if (++frames === FRAMES_TO_JUDGE) {
          if (slowFrames > frames / 2 && quality < scales.length - 1) {
            quality++;
            resize();
          }
          frames = 0;
          slowFrames = 0;
        }
      }
      if (now <= moveFrom) return;
      glide(now);
      let pace = 1;
      if (live) {
        const voice = live.current;
        const level = voice ? voice.level() : null;
        heard = level !== null;
        if (heard) {
          loud += (level - loud) * 0.2;
          gain = 0.3 + loud * 2;
          pace = 0.6 + loud * 2.5;
        }
        // Nothing to hear: they rest
        if (!voice && !from) return;
      }
      // Added up, not multiplied, so that a change of speed never makes the lines jump
      if (shown) phase += (Math.min(elapsed, 100) / 1000) * shown.speed * pace;
      // While the page scrolls, the lines wait, so that scrolling stays smooth
      if (now - drawn >= DRAW_EVERY_MS && now - scrolled > 120) {
        drawn = now;
        draw();
      }
    };

    const start = () => {
      if (frame || still) return;
      last = 0;
      frame = requestAnimationFrame(loop);
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      frame = 0;
    };

    const stopListening = onVoice((voice) => {
      const next = Object.fromEntries(KEYS.map((key) => [key, voice[key] ?? 0]));
      if (!shown || still) {
        shown = next;
        from = null;
        draw();
      } else {
        from = shown;
        target = next;
        glideStart = performance.now();
      }
    });
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(canvas);
    const viewObserver = new IntersectionObserver(([entry]) => (entry.isIntersecting ? start() : stop()));
    viewObserver.observe(canvas);
    const onScroll = () => (scrolled = performance.now());
    window.addEventListener('scroll', onScroll, { passive: true, capture: true });
    const onVisibility = () => (document.hidden ? stop() : start());
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      stop();
      stopListening();
      resizeObserver.disconnect();
      viewObserver.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('scroll', onScroll, { capture: true });
    };
  }, [light, live, even]);

  return <canvas ref={canvasRef} className={className} style={{ display: 'block', width: '100%', height: '100%' }} aria-hidden="true" />;
}

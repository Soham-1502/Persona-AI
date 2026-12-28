"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Pause, PencilLine, Play, RotateCcw, RotateCw } from "lucide-react";
import { clock } from "@/lib/video-lesson";
import styles from "./video.module.css";

const POINTS = 480;
const MOVE_EVERY_MS = 33;

/** The line in a skill's voice. `near` is where it moves, `lift` how far into that movement it is. */
function linePath(voice, scale, near = 0, lift = 0) {
  const { amp, freq, sharp = 0, hump = 0 } = voice;
  const height = 6 + Math.min(amp, 0.17) * 95;
  let path = "";
  for (let p = 0; p <= POINTS; p++) {
    const u = p / POINTS;
    const x = u * 8;
    let wave = Math.sin(x * freq);
    if (sharp) wave = Math.sign(wave) * Math.abs(wave) ** (1 + sharp * 3);
    // Uneven, the way speech is
    const loud = 0.45 + 0.55 * Math.abs(Math.sin(x * 1.7 + 0.4) * Math.cos(x * 0.6));
    const strike = hump * 60 * Math.exp(-(((u - 0.68) / 0.05) ** 2));
    const moving = lift ? Math.exp(-(((u - near) / 0.035) ** 2)) * Math.sin(u * 190 - lift) * 7 : 0;
    const y = 32 - (wave * height * loud + strike + moving) * scale;
    path += `${p ? "L" : "M"}${(u * 1000).toFixed(1)} ${y.toFixed(1)}`;
  }
  return path;
}

/**
 * The video's timeline, drawn as a voice. It reads the player itself and changes only its own
 * elements, so that the page around it isn't drawn again while a video plays.
 */
export default function Timeline({ player, playing, voice, notes, onSeek, onToggle, onAddNote }) {
  const clip = useId();
  const [duration, setDuration] = useState(0);
  const [tip, setTip] = useState(null); // { place: 0–1, text }
  const slider = useRef(null);
  const played = useRef(null);
  const time = useRef(null);
  const lines = useRef([]);
  const dragging = useRef(false);

  const resting = [linePath(voice, 1), linePath(voice, -0.45)];

  useEffect(() => {
    if (!player) return;
    const show = () => {
      const length = player.getDuration?.() || 0;
      const at = Math.min(length, player.getCurrentTime?.() || 0);
      setDuration(length);
      played.current?.setAttribute("width", length ? (at / length) * 1000 : 0);
      const label = `${clock(at)} / ${clock(length)}`;
      if (time.current && time.current.textContent !== label) {
        time.current.textContent = label;
        slider.current.setAttribute("aria-valuenow", Math.floor(at));
        slider.current.setAttribute("aria-valuetext", `${spoken(at)} of ${spoken(length)}`);
      }
      return length ? at / length : 0;
    };
    show();
    const timer = setInterval(show, 250);
    return () => clearInterval(timer);
  }, [player]);

  // While the video plays, the line moves gently around the current place
  useEffect(() => {
    if (!player || !playing || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const [main, echo] = [linePath(voice, 1), linePath(voice, -0.45)];
    const paths = lines.current;
    let frame = 0;
    let drawn = 0;
    const move = (now) => {
      frame = requestAnimationFrame(move);
      if (now - drawn < MOVE_EVERY_MS) return;
      drawn = now;
      const near = (player.getCurrentTime?.() || 0) / (player.getDuration?.() || 1);
      const lift = 1 + now / 110;
      const [a, b] = [linePath(voice, 1, near, lift), linePath(voice, -0.45, near, lift)];
      paths.forEach((path, i) => path?.setAttribute("d", i % 2 ? b : a));
    };
    frame = requestAnimationFrame(move);
    return () => {
      cancelAnimationFrame(frame);
      paths.forEach((path, i) => path?.setAttribute("d", i % 2 ? echo : main));
    };
  }, [player, playing, voice]);

  const placeOf = (event) => {
    const box = slider.current.getBoundingClientRect();
    return Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
  };

  const point = (event) => {
    const place = placeOf(event);
    setTip({ place, text: clock(place * duration) });
    if (dragging.current) onSeek(place * duration);
  };

  const keys = (event) => {
    const at = player?.getCurrentTime?.() || 0;
    const wanted = { ArrowLeft: at - 5, ArrowDown: at - 5, ArrowRight: at + 5, ArrowUp: at + 5, Home: 0, End: duration }[event.key];
    if (event.key === " ") onToggle();
    else if (wanted === undefined) return;
    else onSeek(wanted);
    event.preventDefault();
  };

  const layer = (ref, className) => (
    <g className={className}>
      <path ref={(path) => (lines.current[ref] = path)} d={resting[0]} />
      <path ref={(path) => (lines.current[ref + 1] = path)} d={resting[1]} className={styles.echo} />
    </g>
  );

  return (
    <div className={styles.timeline}>
      <div className={styles.track}>
        <svg viewBox="0 0 1000 64" preserveAspectRatio="none" aria-hidden="true">
          <clipPath id={clip}>
            <rect ref={played} x="0" y="-20" width="0" height="104" />
          </clipPath>
          {layer(0, styles.ahead)}
          <g clipPath={`url(#${clip})`}>{layer(2, styles.behind)}</g>
        </svg>
        <div
          ref={slider}
          className={styles.slider}
          role="slider"
          tabIndex={0}
          aria-label="Place in the video"
          aria-valuemin={0}
          aria-valuemax={Math.floor(duration)}
          aria-valuenow={0}
          onKeyDown={keys}
          onPointerDown={(event) => {
            if (event.button !== 0 || !duration) return;
            dragging.current = true;
            event.currentTarget.setPointerCapture?.(event.pointerId);
            point(event);
          }}
          onPointerMove={(event) => duration && point(event)}
          onPointerUp={(event) => {
            dragging.current = false;
            if (event.pointerType !== "mouse") setTip(null);
          }}
          onPointerCancel={() => {
            dragging.current = false;
            setTip(null);
          }}
          onPointerLeave={() => !dragging.current && setTip(null)}
        />
        {/* For the pointer only: the notes below lead to the same places */}
        {duration > 0 &&
          notes.map((note) => {
            const place = Math.min(1, note.seconds / duration);
            const words = note.text.split(/\s+/).slice(0, 8).join(" ");
            const text = `${clock(note.seconds)} · ${words}${words.length < note.text.trim().length ? "…" : ""}`;
            return (
              <button
                key={note.id}
                type="button"
                tabIndex={-1}
                aria-hidden="true"
                className={styles.mark}
                style={{ left: `${place * 100}%` }}
                onPointerEnter={() => setTip({ place, text })}
                onPointerLeave={() => setTip(null)}
                onClick={() => onSeek(note.seconds)}
              />
            );
          })}
        {tip && (
          <p className={styles.tip} style={{ left: `${tip.place * 100}%`, transform: `translateX(-${tip.place * 100}%)` }} aria-hidden="true">
            {tip.text}
          </p>
        )}
      </div>

      <div className={styles.controls}>
        <button type="button" className={styles.round} onClick={onToggle} disabled={!player} aria-label={playing ? "Pause" : "Play"}>
          {playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
        </button>
        <button type="button" className={styles.round} onClick={() => onSeek((player.getCurrentTime() || 0) - 5)} disabled={!player} aria-label="Back 5 seconds">
          <RotateCcw size={17} aria-hidden="true" />
        </button>
        <button type="button" className={styles.round} onClick={() => onSeek((player.getCurrentTime() || 0) + 5)} disabled={!player} aria-label="Forward 5 seconds">
          <RotateCw size={17} aria-hidden="true" />
        </button>
        <span ref={time} className={styles.time}>
          0:00 / 0:00
        </span>
        <button type="button" className={styles.addNote} onClick={onAddNote}>
          <PencilLine size={16} aria-hidden="true" /> Add a note
        </button>
      </div>
    </div>
  );
}

/** A time as a screen reader should say it. */
function spoken(seconds) {
  const whole = Math.floor(seconds);
  const [minutes, rest] = [Math.floor(whole / 60), whole % 60];
  const some = (n, unit) => `${n} ${unit}${n === 1 ? "" : "s"}`;
  return minutes ? `${some(minutes, "minute")} ${rest}` : some(rest, "second");
}

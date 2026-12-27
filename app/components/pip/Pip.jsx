"use client";

import { useEffect, useId, useRef } from "react";
import { bringToLife } from "./alive";
import styles from "./Pip.module.css";

const INK = "#241a40";
const BODY = "M50 12 C79 12 92 25 92 46 C92 67 79 80 52 80 L44 80 C37 80.5 32 79 28 77 C14 72 8 62 8 46 C8 25 21 12 50 12 Z";
const TAIL = "M29 70 L47 77 L44 80 C40 88 32 93 23 94 C27 89 29 83 28 77 Z";

const MOUTHS = {
  hello: "M41 63 Q50 71 59 63",
  think: "M45 66 Q50 64.5 56 66",
  cheer: "M39 61 Q50 77 61 61 Z",
  oops: "M42 69 Q50 62 58 69",
  listen: "M46 65 a4 4 0 1 0 8 0 a4 4 0 1 0 -8 0",
  talk: "M41 64 Q50 59 59 64 Q50 77 41 64 Z",
};
const OPEN_MOUTHS = new Set(["cheer", "listen", "talk"]);

// The four-point spark that floats beside Pip
const spark = (x, y, r) =>
  `M${x} ${y - r} Q${x + r * 0.22} ${y - r * 0.22} ${x + r} ${y} Q${x + r * 0.22} ${y + r * 0.22} ${x} ${y + r} Q${x - r * 0.22} ${y + r * 0.22} ${x - r} ${y} Q${x - r * 0.22} ${y - r * 0.22} ${x} ${y - r} Z`;

/** PersonaAI's companion: a speech bubble that is alive. */
export default function Pip({ mood = "hello", size = 96, className = "" }) {
  const id = useId();
  const svg = useRef(null);
  const paint = `url(#${id}body)`;

  useEffect(() => bringToLife(svg.current), []);

  return (
    <svg
      ref={svg}
      viewBox="0 0 100 100"
      width={size}
      height={size}
      role="img"
      aria-label="Pip, your PersonaAI companion"
      className={`${styles.pip} ${className}`}
      data-mood={MOUTHS[mood] ? mood : "hello"}
      overflow="visible"
    >
      <defs>
        {/* One gradient across body and tail, so they look like one shape */}
        <linearGradient id={`${id}body`} gradientUnits="userSpaceOnUse" x1="18" y1="12" x2="62" y2="94">
          <stop offset="0%" stopColor="#d9c6ff" />
          <stop offset="48%" stopColor="#9b74e0" />
          <stop offset="100%" stopColor="#6a48b8" />
        </linearGradient>
        <radialGradient id={`${id}glow`}>
          <stop offset="0%" stopColor="#ff9ec4" stopOpacity="0.75" />
          <stop offset="100%" stopColor="#ff9ec4" stopOpacity="0" />
        </radialGradient>
        <clipPath id={`${id}clip`}>
          <path d={BODY} />
        </clipPath>
      </defs>

      <g className={styles.drop}>
        <g className={styles.move}>
          <g className={styles.breathe}>
            <path className={styles.tail} d={TAIL} fill={paint} />
            <path d={BODY} fill={paint} />
            <g clipPath={`url(#${id}clip)`}>
              <ellipse cx="62" cy="80" rx="34" ry="17" fill={`url(#${id}glow)`} />
            </g>
            <ellipse cx="26" cy="27" rx="7" ry="4" transform="rotate(-42 26 27)" fill="#fff" opacity="0.75" />

            <g data-face="">
              {mood === "cheer" ? (
                <g stroke={INK} strokeWidth="5" fill="none" strokeLinecap="round">
                  <path d="M28 47 Q37 36 46 47" />
                  <path d="M54 47 Q63 36 72 47" />
                </g>
              ) : (
                <g className={styles.eyes}>
                  {[36.5, 63.5].map((x) => (
                    <g key={x}>
                      <ellipse cx={x} cy="44" rx="10.5" ry="12.5" fill="#fff" />
                      <g data-pupil="">
                        <g className={styles.gaze}>
                          <circle cx={x + (x < 50 ? 1 : -1)} cy="45" r="6" fill={INK} />
                          <circle cx={x + (x < 50 ? 3.2 : 1.2)} cy="42.4" r="2.2" fill="#fff" />
                        </g>
                      </g>
                    </g>
                  ))}
                </g>
              )}
              {mood === "oops" && (
                <g stroke={INK} strokeWidth="3.6" fill="none" strokeLinecap="round">
                  <path d="M27 30 Q35 28 43 23" />
                  <path d="M73 30 Q65 28 57 23" />
                </g>
              )}
              <path
                className={styles.mouth}
                d={MOUTHS[mood] ?? MOUTHS.hello}
                stroke={INK}
                strokeWidth={OPEN_MOUTHS.has(mood) ? 2 : 4}
                fill={OPEN_MOUTHS.has(mood) ? INK : "none"}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </g>
          </g>

          <path className={styles.spark} d={spark(89, 13, 9)} fill="#f6c453" />

          {mood === "think" && (
            <g fill="#9b74e0">
              {[[17, 15, 3], [9, 9, 3.8], [1, 1, 4.6]].map(([cx, cy, r], i) => (
                <circle key={i} className={styles.dot} style={{ animationDelay: `${i * 0.25}s` }} cx={cx} cy={cy} r={r} />
              ))}
            </g>
          )}
          {mood === "listen" && (
            <g stroke="#9b74e0" strokeWidth="3.5" fill="none" strokeLinecap="round">
              <path className={styles.ring} d="M96 39 Q101 48 96 57" />
              <path className={styles.ring} style={{ animationDelay: "0.3s" }} d="M102 33 Q110 48 102 63" />
            </g>
          )}
          {mood === "cheer" && (
            <g fill="#f6c453" className={styles.sparks}>
              <path d={spark(7, 20, 7)} />
              <path d={spark(98, 58, 5.5)} />
              <path d={spark(68, 1, 4.5)} />
            </g>
          )}
        </g>
      </g>
    </svg>
  );
}

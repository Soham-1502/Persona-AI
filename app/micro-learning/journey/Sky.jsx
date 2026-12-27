"use client";

import { useEffect, useRef } from "react";
import styles from "./sky.module.css";

// The same stars on every visit
function stars(count, seed, size) {
  let state = seed;
  const next = () => (state = (state * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: count }, (_, i) => (
    <circle key={i} cx={`${(next() * 100).toFixed(2)}%`} cy={`${(next() * 100).toFixed(2)}%`} r={(0.4 + next() * size).toFixed(2)} opacity={(0.35 + next() * 0.6).toFixed(2)} />
  ));
}

const LAYERS = [
  { depth: 6, content: stars(64, 7, 0.7) },
  { depth: 14, content: stars(32, 23, 1) },
  { depth: 24, content: stars(14, 41, 1.4) },
];

/** A quiet sky: three layers of stars and soft clouds that move a little against each other with the mouse. */
export default function Sky() {
  const sky = useRef(null);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce), (pointer: coarse)").matches) return;
    let frame = 0;
    let pointer;
    const move = () => {
      frame = 0;
      for (const layer of sky.current.querySelectorAll("[data-depth]")) {
        const depth = Number(layer.dataset.depth);
        layer.style.transform = `translate3d(${(pointer.x * depth).toFixed(1)}px, ${(pointer.y * depth).toFixed(1)}px, 0)`;
      }
    };
    const follow = (event) => {
      pointer = { x: 0.5 - event.clientX / window.innerWidth, y: 0.5 - event.clientY / window.innerHeight };
      frame ||= requestAnimationFrame(move);
    };
    window.addEventListener("pointermove", follow, { passive: true });
    return () => {
      window.removeEventListener("pointermove", follow);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div ref={sky} className={styles.sky} aria-hidden="true">
      <div className={styles.clouds} data-depth="10" />
      {LAYERS.map(({ depth, content }) => (
        <svg key={depth} className={styles.layer} data-depth={depth}>
          {content}
        </svg>
      ))}
    </div>
  );
}

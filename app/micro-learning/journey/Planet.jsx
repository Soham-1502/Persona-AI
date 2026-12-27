"use client";

import { useId } from "react";
import styles from "./planet.module.css";

/** What the planet is made of, besides its round body. */
function surface(look) {
  if (look === "bands") {
    return (
      <g fill="#fff" opacity="0.22">
        <ellipse cx="50" cy="34" rx="44" ry="5" />
        <ellipse cx="50" cy="58" rx="44" ry="7" />
        <ellipse cx="50" cy="75" rx="44" ry="3.5" />
      </g>
    );
  }
  if (look === "clouds") {
    return (
      <g fill="#fff" opacity="0.32">
        <ellipse cx="34" cy="33" rx="17" ry="6.5" />
        <ellipse cx="45" cy="29" rx="10" ry="6" />
        <ellipse cx="67" cy="67" rx="19" ry="6" />
        <ellipse cx="59" cy="63" rx="9" ry="5.5" />
      </g>
    );
  }
  if (look === "craters") {
    return (
      <g fill="#1b1030" opacity="0.2">
        <circle cx="33" cy="33" r="8" />
        <circle cx="68" cy="58" r="11" />
        <circle cx="39" cy="69" r="5" />
        <circle cx="64" cy="28" r="4" />
      </g>
    );
  }
  return null;
}

/** A planet drawn from a few shapes, with its category's icon on it. */
export default function Planet({ colour, look, Icon }) {
  const id = useId();
  const ring = <ellipse cx="50" cy="50" rx="48" ry="13" fill="none" stroke={colour} strokeWidth="4.5" />;

  return (
    <span className={styles.planet} style={{ "--colour": colour }} aria-hidden="true">
      <svg viewBox="0 0 100 100" className={styles.body} focusable="false">
        <defs>
          <radialGradient id={`${id}light`} cx="34%" cy="30%" r="75%">
            <stop offset="0%" stopColor="#fff" stopOpacity="0.55" />
            <stop offset="55%" stopColor="#fff" stopOpacity="0" />
            <stop offset="100%" stopColor="#10062a" stopOpacity="0.55" />
          </radialGradient>
          <clipPath id={`${id}clip`}>
            <circle cx="50" cy="50" r="36" />
          </clipPath>
        </defs>
        {look === "ring" && (
          <g transform="rotate(-18 50 50)" opacity="0.7">
            {ring}
          </g>
        )}
        <circle cx="50" cy="50" r="36" fill={colour} />
        <g clipPath={`url(#${id}clip)`}>{surface(look)}</g>
        <circle cx="50" cy="50" r="36" className={styles.pastel} />
        <circle cx="50" cy="50" r="36" fill={`url(#${id}light)`} />
        {look === "ring" && (
          // The near half of the ring passes in front
          <g transform="rotate(-18 50 50)">
            <path d="M2 50 A48 13 0 0 0 98 50" fill="none" stroke={colour} strokeWidth="4.5" strokeLinecap="round" />
          </g>
        )}
        {look === "moon" && (
          <g>
            <circle cx="87" cy="23" r="9" fill="#d9d2ee" />
            <circle cx="84.5" cy="21" r="2.4" fill="#aaa0c8" />
          </g>
        )}
      </svg>
      {Icon && <Icon className={styles.icon} strokeWidth={2} />}
    </span>
  );
}

"use client";

import { useId } from "react";
import { motion, useReducedMotion } from "framer-motion";

const MOUTHS = {
  hello: "M38 63 Q50 72 62 63",
  think: "M42 66 L58 66",
  cheer: "M36 61 Q50 80 64 61 Z",
  oops: "M40 69 Q50 61 60 69",
};

/** PersonaAI's companion: a small spark with a face. */
export default function Pip({ mood = "hello", size = 96, className = "" }) {
  const id = useId();
  const still = useReducedMotion();
  const animation = still
    ? {}
    : mood === "cheer"
      ? { y: [0, -10, 0], rotate: [0, -8, 8, 0] }
      : { y: [0, -4, 0] };

  return (
    <motion.svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      role="img"
      aria-label="Pip, your PersonaAI companion"
      className={className}
      animate={animation}
      transition={{ duration: mood === "cheer" ? 0.9 : 3, repeat: mood === "cheer" ? 2 : Infinity, ease: "easeInOut" }}
    >
      <defs>
        <radialGradient id={id} cx="35%" cy="30%" r="80%">
          <stop offset="0%" stopColor="#d9c6ff" />
          <stop offset="55%" stopColor="#9b74e0" />
          <stop offset="100%" stopColor="#6a48b8" />
        </radialGradient>
      </defs>
      {/* Antenna spark */}
      <path d="M50 19 Q53 11 60 9" stroke="#8d6ad6" strokeWidth="3" fill="none" strokeLinecap="round" />
      <path d="M64 1 l2.2 5.3 5.3 2.2 -5.3 2.2 -2.2 5.3 -2.2 -5.3 -5.3 -2.2 5.3 -2.2 z" fill="#f6c453" />
      {/* Body */}
      <path d="M50 18 C76 18 90 35 90 57 C90 80 73 94 50 94 C27 94 10 80 10 57 C10 35 24 18 50 18 Z" fill={`url(#${id})`} />
      {/* Eyes */}
      {mood === "cheer" ? (
        <g stroke="#221a3a" strokeWidth="4" fill="none" strokeLinecap="round">
          <path d="M31 49 Q37 41 43 49" />
          <path d="M57 49 Q63 41 69 49" />
        </g>
      ) : (
        <g>
          <ellipse cx="37" cy="47" rx="7" ry="9" fill="#fff" />
          <ellipse cx="63" cy="47" rx="7" ry="9" fill="#fff" />
          <circle cx={mood === "think" ? 39 : 38} cy={mood === "think" ? 43 : 48} r="4" fill="#221a3a" />
          <circle cx={mood === "think" ? 65 : 62} cy={mood === "think" ? 43 : 48} r="4" fill="#221a3a" />
        </g>
      )}
      <path d={MOUTHS[mood] ?? MOUTHS.hello} stroke="#221a3a" strokeWidth="4" fill={mood === "cheer" ? "#221a3a" : "none"} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="24" cy="62" r="5" fill="#ff9ec4" opacity="0.55" />
      <circle cx="76" cy="62" r="5" fill="#ff9ec4" opacity="0.55" />
    </motion.svg>
  );
}

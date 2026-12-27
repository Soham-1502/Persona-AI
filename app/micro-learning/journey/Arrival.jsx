"use client";

import { useState } from "react";
import { arrivalColour, arrived } from "./flight";
import styles from "./flight.module.css";

/** The planet's colour, fading from a page that was flown to. */
export default function Arrival() {
  const [colour, setColour] = useState(arrivalColour);
  if (!colour) return null;
  const done = () => {
    arrived();
    setColour(null);
  };
  return <div className={styles.arrival} style={{ background: colour }} onAnimationEnd={done} aria-hidden="true" />;
}

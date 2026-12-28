"use client";

import { useEffect, useRef, useState } from "react";
import { aboutParts } from "@/lib/video-lesson";
import styles from "./video.module.css";

/** The video's description, as React elements: web addresses are links, times go to that place. */
export default function About({ description, onSeek, shown }) {
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  const text = useRef(null);

  // Can only be measured while the tab is open
  useEffect(() => {
    if (shown && !open && text.current) setLong(text.current.scrollHeight > text.current.clientHeight + 4);
  }, [shown, open, description]);

  if (description === null) return <p className={styles.quiet} role="status">Loading the description…</p>;
  if (description === false) return <p className={styles.quiet}>The description couldn&apos;t be loaded.</p>;
  if (!description.trim()) return <p className={styles.quiet}>This video has no description.</p>;

  return (
    <>
      <p ref={text} className={styles.description} data-cut={!open || undefined}>
        {aboutParts(description).map((part, i) =>
          part.link ? (
            <a key={i} href={part.link} target="_blank" rel="noopener noreferrer">{part.link}</a>
          ) : part.time ? (
            <button key={i} type="button" onClick={() => onSeek(part.seconds)}>{part.time}</button>
          ) : (
            part.text
          ),
        )}
      </p>
      {(long || open) && (
        <button type="button" className={styles.link} aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "Show less" : "Show more"}
        </button>
      )}
    </>
  );
}

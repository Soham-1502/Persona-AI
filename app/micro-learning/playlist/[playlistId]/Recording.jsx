"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { clockTime } from "@/lib/duration";
import styles from "./course.module.css";

const seconds = (video) =>
  clockTime(video?.contentDetails?.duration)
    .split(":")
    .reduce((sum, part) => sum * 60 + Number(part), 0);

// One peak, with a faint echo under it. The line's rest is at 70 of 100.
const peak = (height) => {
  const shape = (to) => `M 0 70 C 30 70 33 ${to} 50 ${to} C 67 ${to} 70 70 100 70`;
  return { up: shape(70 - height), echo: shape(70 + height * 0.35) };
};

/**
 * A course as a voice recording: every lesson is a peak, and a longer one is higher.
 * Only for the eye: the list below says the same to everyone, so this is hidden from screen readers.
 */
export default function Recording({ videos, total, size, page, onPage, stateOf, next, fresh, playlistId }) {
  const [pointed, setPointed] = useState(null);
  const start = page * size;
  const slots = Array.from({ length: Math.max(0, Math.min(size, total - start)) }, (_, i) => videos[start + i]);
  const longest = Math.max(1, ...slots.map(seconds));
  const pages = Math.ceil(total / size);

  const named = pointed ?? (next >= start && next < start + slots.length ? next : null);
  const video = named === null ? null : videos[named];
  const place = video ? ((named - start + 0.5) / slots.length) * 100 : 0;

  return (
    <div className={styles.recording}>
      <div aria-hidden="true">
        <div className={styles.wave} style={{ maxWidth: slots.length * 160 }} onPointerLeave={() => setPointed(null)}>
          <p className={styles.tip} style={{ left: `${place}%`, transform: `translateX(-${place}%)` }}>
            {video &&
              (pointed === null
                ? `Next · ${video.snippet.title}`
                : [`${named + 1}. ${video.snippet.title}`, clockTime(video.contentDetails?.duration)].filter(Boolean).join(" · "))}
          </p>
          {slots.map((lesson, i) => {
            const index = start + i;
            if (!lesson) {
              return (
                <span key={index} className={styles.peak}>
                  <svg viewBox="0 0 100 100" preserveAspectRatio="none">
                    <path d="M 0 70 L 100 70" />
                  </svg>
                </span>
              );
            }
            const shape = peak(10 + 52 * Math.sqrt(seconds(lesson) / longest));
            return (
              <Link
                key={lesson.id}
                href={`/micro-learning/video/${lesson.id}?list=${playlistId}`}
                prefetch={false}
                tabIndex={-1}
                className={styles.peak}
                data-state={stateOf(lesson)}
                data-next={index === next || undefined}
                data-fresh={fresh.has(lesson.id) || undefined}
                onPointerEnter={() => setPointed(index)}
              >
                <svg viewBox="0 0 100 100" preserveAspectRatio="none">
                  <path d={shape.up} />
                  <path d={shape.echo} className={styles.echo} />
                </svg>
              </Link>
            );
          })}
        </div>
      </div>
      {pages > 1 && (
        <div className={styles.pages}>
          <button type="button" aria-label="Earlier lessons in the recording" disabled={page === 0} onClick={() => onPage(page - 1)}>
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <p>
            Lessons {start + 1}–{Math.min(start + size, total)} of {total}
          </p>
          <button type="button" aria-label="Later lessons in the recording" disabled={page >= pages - 1} onClick={() => onPage(page + 1)}>
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}

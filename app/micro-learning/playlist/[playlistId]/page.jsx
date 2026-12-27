"use client";

import Link from "next/link";
import { Suspense, useEffect, useRef, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { Check, Star } from "lucide-react";
import Pip from "@/app/components/pip/Pip";
import BackButton from "@/app/components/micro-learning/BackButton";
import { authFetch } from "@/lib/auth-client";
import { clockTime } from "@/lib/duration";
import { categoryOfPlaylist, modeOf } from "@/lib/skill-catalog";
import { usePlaylist } from "@/lib/use-playlist";
import { lookOf } from "../../journey/looks";
import Planet from "../../journey/Planet";
import Sky from "../../journey/Sky";
import styles from "./path.module.css";

// Where stop number i stands: in percent on wide screens, in pixels on phones
const wide = (i) => Math.round(50 + 17 * Math.sin(i * 0.9));
const narrow = (i) => Math.round(62 + 12 * Math.sin(i * 0.9));

/** The piece of path from the stop before to this one. */
function Line({ from, to, filled, fresh }) {
  const shape = (a, b) => <path d={`M ${a} 0 C ${a} 50 ${b} 50 ${b} 100`} vectorEffect="non-scaling-stroke" />;
  const name = (side) => `${styles.line} ${side} ${filled ? styles.filled : ""} ${fresh ? styles.fresh : ""}`;
  return (
    <>
      <svg className={name(styles.wide)} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {shape(wide(from), wide(to))}
      </svg>
      <svg className={name(styles.narrow)} viewBox="0 0 112 100" preserveAspectRatio="none" aria-hidden="true">
        {shape(narrow(from), narrow(to))}
      </svg>
    </>
  );
}

function Lesson({ video, index, playlistId, state, next, finished }) {
  const x = wide(index);
  const length = clockTime(video.contentDetails?.duration);
  const picture = video.snippet.thumbnails?.medium?.url || video.snippet.thumbnails?.default?.url;
  return (
    <Link
      href={`/micro-learning/video/${video.id}?list=${playlistId}`}
      id={`lesson-${index + 1}`}
      className={styles.lesson}
      data-state={state}
      data-next={next || undefined}
      data-side={x > 50 ? "left" : "right"}
      style={{ "--wide": x, "--narrow": narrow(index) }}
    >
      <span className={styles.stop}>
        {picture && <img src={picture} alt="" loading="lazy" />}
        {state === "watched" && (
          <svg className={styles.half} viewBox="0 0 100 100" aria-hidden="true">
            <path d="M 50 3 A 47 47 0 0 1 50 97" />
          </svg>
        )}
        {state === "done" && <Check className={styles.tick} strokeWidth={3.5} aria-hidden="true" />}
      </span>
      <span className={styles.text}>
        <span className={styles.meta}>
          Lesson {index + 1}
          {length && ` · ${length}`}
          {next && !finished && " · Next"}
          {state !== "new" && <span className="sr-only">, {state}</span>}
        </span>
        <span className={styles.name}>{video.snippet.title}</span>
      </span>
    </Link>
  );
}

function LessonPath({ playlistId }) {
  const asked = useSearchParams().get("category");
  const category = categoryOfPlaylist(playlistId, asked);
  const { videos, error, started, more, loadMore, loadUntil } = usePlaylist(playlistId);
  const [info, setInfo] = useState(null);
  const [way, setWay] = useState(null);
  const [sought, setSought] = useState(null); // set once the next lesson is loaded
  const [number, setNumber] = useState("");
  const [goTo, setGoTo] = useState(0);
  const end = useRef(null);

  useEffect(() => {
    const read = (url) => authFetch(url).then((res) => (res.ok ? res.json() : Promise.reject()));
    const id = encodeURIComponent(playlistId);
    read(`/api/micro-learning/playlists?ids=${id}`).then((found) => setInfo(found[0] ?? null)).catch(() => {});
    read(`/api/micro-learning/journey?playlistId=${id}`).then(setWay).catch(() => setWay({ done: [], watched: [], playlists: {} }));
  }, [playlistId]);

  const done = new Set(way?.done);
  const watched = new Set(way?.watched);
  const open = way?.current?.videoId;
  const openHere = open && way.current.playlistId === playlistId ? open : null;
  const openIndex = videos.findIndex((video) => video.id === open);
  const unseen = videos.findIndex((video) => !done.has(video.id) && !watched.has(video.id));
  // The open lesson, otherwise the first that isn't watched or done. -1 when all are.
  const nextIndex = openIndex >= 0 ? openIndex : unseen;
  const finished = started && !more && videos.length > 0 && nextIndex < 0;
  const reached = finished ? videos.length : nextIndex;
  const total = started && !more ? videos.length : (info?.contentDetails?.itemCount ?? videos.length);
  const doneCount = Math.min(total, Math.max(way?.playlists[playlistId]?.done ?? 0, videos.filter((video) => done.has(video.id)).length));

  // A long playlist: read on until the next lesson is there
  useEffect(() => {
    if (!way) return;
    let gone = false;
    const seen = new Set([...way.done, ...way.watched]);
    const isNext = (video) => (openHere ? video.id === openHere : !seen.has(video.id));
    loadUntil((list) => list.some(isNext)).then((list) => {
      if (gone || list.error) return;
      let position = list.videos.findIndex((video) => video.id === way.current?.videoId);
      if (position < 0) position = list.videos.findIndex((video) => !seen.has(video.id));
      if (position < 0) position = list.videos.length;
      // Further along than last time: the path fills up to here and Pip cheers, once
      let from = position;
      try {
        const key = `ml_path:${playlistId}`;
        const before = localStorage.getItem(key);
        if (before !== null && Number(before) < position) from = Number(before);
        localStorage.setItem(key, position);
      } catch {}
      setSought({ position, from });
    });
    return () => {
      gone = true;
    };
  }, [way, openHere, playlistId, loadUntil]);

  const scrollTo = (lesson, focus) => {
    const link = document.getElementById(`lesson-${lesson}`);
    if (!link) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    link.scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" });
    if (focus) link.focus({ preventScroll: true });
  };

  // The page moves to where Pip waits, unless that is the start
  useEffect(() => {
    if (sought?.position > 0) scrollTo(Math.min(sought.position + 1, videos.length));
    // Only when the place is first found
  }, [sought]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!goTo) return;
    loadUntil((list) => list.length >= goTo).then((list) => {
      // Drawn by the next frame
      requestAnimationFrame(() => requestAnimationFrame(() => scrollTo(Math.min(goTo, list.videos.length), true)));
      setGoTo(0);
    });
  }, [goTo, loadUntil]);

  // The next 50 are asked for shortly before the end of the path is reached
  useEffect(() => {
    if (!sought || !more || error || !end.current) return;
    const watcher = new IntersectionObserver(([entry]) => entry.isIntersecting && loadMore(), { rootMargin: "400px" });
    watcher.observe(end.current);
    return () => watcher.disconnect();
  }, [sought, more, error, loadMore, videos.length]);

  const academic = category && modeOf(category) === "academic";
  const back = category ? `/micro-learning/category/${category.slug}?guide=${playlistId}${academic ? "&mode=academic" : ""}` : "back";
  const cheer = sought && sought.from < sought.position;

  return (
    <div className={styles.page} style={{ "--colour": lookOf(category?.slug).colour }}>
      <Sky />
      <BackButton target={back} />

      <header className={styles.head}>
        {category && (
          <Link href={back} className={styles.planet}>
            <Planet {...lookOf(category.slug)} />
            {category.name}
          </Link>
        )}
        <h1 className={styles.title}>{info?.snippet.title ?? "Your lessons"}</h1>
        {info && <p className={styles.teacher}>{info.snippet.channelTitle}</p>}
        {total > 0 && way && (
          <>
            <p className={styles.count}>{doneCount} of {total} lesson{total === 1 ? "" : "s"} done</p>
            <div className={styles.bar} aria-hidden="true">
              <span style={{ transform: `scaleX(${doneCount / total})` }} />
            </div>
          </>
        )}
        {total > 50 && (
          <form
            className={styles.jump}
            onSubmit={(event) => {
              event.preventDefault();
              const wanted = Math.min(total, Math.max(1, Math.round(Number(number)) || 0));
              if (number) setGoTo(wanted);
            }}
          >
            <label htmlFor="go-to-lesson">Go to lesson</label>
            <input id="go-to-lesson" type="number" min="1" max={total} inputMode="numeric" value={number} onChange={(event) => setNumber(event.target.value)} />
            <button type="submit" className={styles.button} disabled={goTo > 0}>Go</button>
          </form>
        )}
      </header>

      {cheer && (
        <p className={styles.said} role="status">
          {finished ? "You did it: every lesson on this path!" : "Nice work! Here's your next stop."}
        </p>
      )}

      {!started && !error && (
        <div className={styles.note} role="status">
          <Pip mood="think" size={88} />
          <p>Drawing your path…</p>
        </div>
      )}

      {error && !videos.length && (
        <div className={styles.note} role="alert">
          <Pip mood="oops" size={88} />
          <p>{error}</p>
          <button type="button" className={styles.button} onClick={loadMore}>Try again</button>
        </div>
      )}

      {started && !more && !videos.length && !error && (
        <div className={styles.note}>
          <Pip mood="think" size={88} />
          <p>This playlist has no lessons yet.</p>
        </div>
      )}

      {videos.length > 0 && way && (
        <ol className={styles.path} aria-label="Lessons">
          {videos.map((video, i) => {
            const state = done.has(video.id) ? "done" : watched.has(video.id) ? "watched" : "new";
            const next = i === nextIndex;
            const filled = i <= reached;
            return (
              <li key={video.id} className={styles.row}>
                {i > 0 && <Line from={i - 1} to={i} filled={filled} fresh={cheer && i > sought.from && filled} />}
                {i > 0 && i % 10 === 0 && (
                  <p className={styles.milestone} style={{ "--mid-wide": (wide(i - 1) + wide(i)) / 2, "--mid-narrow": (narrow(i - 1) + narrow(i)) / 2 }}>
                    <Star fill="currentColor" aria-hidden="true" />
                    Lessons {i + 1}–{Math.min(i + 10, total)}
                  </p>
                )}
                <Lesson video={video} index={i} playlistId={playlistId} state={state} next={next} finished={finished} />
                {next && (
                  <span className={styles.pip} data-side={wide(i) > 50 ? "right" : "left"} style={{ "--wide": wide(i), "--narrow": narrow(i) }}>
                    <Pip mood={cheer ? "cheer" : "hello"} />
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      )}

      {finished && (
        <div className={styles.cheer}>
          <Pip mood="cheer" size={88} />
          <p>You&apos;ve walked the whole path.</p>
          <Link href={back === "back" ? "/micro-learning" : back} className={styles.button}>Choose another guide</Link>
        </div>
      )}

      {started && more && (
        <div ref={end} className={styles.more}>
          {error && videos.length > 0 && <p role="alert">{error}</p>}
          <button type="button" className={styles.button} onClick={loadMore}>Load more</button>
        </div>
      )}
    </div>
  );
}

function PlaylistPage() {
  const { playlistId } = useParams();
  return <LessonPath key={playlistId} playlistId={playlistId} />;
}

export default function PlaylistVideos() {
  return (
    <Suspense fallback={null}>
      <PlaylistPage />
    </Suspense>
  );
}

"use client";

import Link from "next/link";
import { Fragment, Suspense, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Check } from "lucide-react";
import { authFetch } from "@/lib/auth-client";
import { clockTime } from "@/lib/duration";
import { categoryOfPlaylist, modeOf } from "@/lib/skill-catalog";
import { usePlaylist } from "@/lib/use-playlist";
import Recording from "./Recording";
import styles from "./course.module.css";

const NARROW = "(max-width: 767px)";
const onResize = (changed) => {
  const query = window.matchMedia(NARROW);
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
};
const isNarrow = () => window.matchMedia(NARROW).matches;

/** The lessons done since the last visit, so that their peaks can light up once. */
function newlyDone(playlistId, done) {
  try {
    const key = `ml_done:${playlistId}`;
    const before = JSON.parse(localStorage.getItem(key));
    localStorage.setItem(key, JSON.stringify(done));
    return before ? done.filter((id) => !before.includes(id)) : [];
  } catch {
    return [];
  }
}

function Lesson({ video, index, playlistId, state, next }) {
  const length = clockTime(video.contentDetails?.duration);
  const picture = video.snippet.thumbnails?.medium?.url || video.snippet.thumbnails?.default?.url;
  return (
    <Link
      href={`/micro-learning/video/${video.id}?list=${playlistId}`}
      id={`lesson-${index + 1}`}
      className={styles.lesson}
      data-next={next || undefined}
    >
      <span className={styles.number}>{index + 1}</span>
      {picture ? <img src={picture} alt="" loading="lazy" /> : <span className={styles.blank} />}
      <span className={styles.what}>
        <strong>{video.snippet.title}</strong>
        <small>{length}</small>
      </span>
      <span className={styles.state}>
        {next ? "Next" : state === "watched" ? "Watched" : null}
        {state === "done" && (
          <>
            <Check size={18} aria-hidden="true" />
            <span className="sr-only">Done</span>
          </>
        )}
      </span>
    </Link>
  );
}

function Course({ playlistId }) {
  const router = useRouter();
  const asked = useSearchParams().get("category");
  const category = categoryOfPlaylist(playlistId, asked);
  const { videos, error, started, more, loadMore, loadUntil } = usePlaylist(playlistId);
  const [info, setInfo] = useState(null);
  const [way, setWay] = useState(null);
  const [fresh, setFresh] = useState(() => new Set());
  const [chosen, setChosen] = useState(null); // the page of the recording the user went to
  const [number, setNumber] = useState("");
  const [goTo, setGoTo] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const end = useRef(null);
  const size = useSyncExternalStore(onResize, isNarrow, () => false) ? 20 : 50;

  useEffect(() => {
    const read = (url) => authFetch(url).then((res) => (res.ok ? res.json() : Promise.reject()));
    const id = encodeURIComponent(playlistId);
    read(`/api/micro-learning/playlists?ids=${id}`).then((found) => setInfo(found[0] ?? null)).catch(() => {});
    read(`/api/micro-learning/journey?playlistId=${id}`)
      .then((found) => {
        setWay(found);
        setFresh(new Set(newlyDone(playlistId, found.done)));
      })
      .catch(() => setWay({ done: [], watched: [], playlists: {} }));
  }, [playlistId, attempt]);

  const done = new Set(way?.done);
  const watched = new Set(way?.watched);
  const stateOf = (video) => (done.has(video.id) ? "done" : watched.has(video.id) ? "watched" : "new");
  const open = way?.current?.videoId;
  const openHere = open && way.current.playlistId === playlistId ? open : null;
  const openIndex = videos.findIndex((video) => video.id === open);
  const unseen = videos.findIndex((video) => !done.has(video.id) && !watched.has(video.id));
  // The open lesson, otherwise the first that isn't watched or done. -1 when all are, or it isn't loaded yet.
  const nextIndex = openIndex >= 0 ? openIndex : unseen;
  const finished = Boolean(way) && started && !more && videos.length > 0 && nextIndex < 0;
  const total = started && !more ? videos.length : Math.max(videos.length, info?.contentDetails?.itemCount ?? 0);
  const doneCount = Math.min(total, Math.max(way?.playlists[playlistId]?.done ?? 0, videos.filter((video) => done.has(video.id)).length));
  const begun = Boolean(openHere) || Boolean(way?.playlists[playlistId]) || videos.some((video) => stateOf(video) !== "new");
  const page = Math.min(chosen ?? Math.floor(Math.max(nextIndex, 0) / size), Math.max(0, Math.ceil(total / size) - 1));

  // A long playlist: read on until the next lesson is there
  useEffect(() => {
    if (!way) return;
    const seen = new Set([...way.done, ...way.watched]);
    loadUntil((list) => list.some((video) => (openHere ? video.id === openHere : !seen.has(video.id))));
  }, [way, openHere, loadUntil]);

  // The recording was moved past what is loaded
  useEffect(() => {
    if (chosen !== null) loadUntil((list) => list.length >= (chosen + 1) * size);
  }, [chosen, size, loadUntil]);

  useEffect(() => {
    if (!goTo) return;
    loadUntil((list) => list.length >= goTo).then((list) => {
      // Drawn by the next frame
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          const link = document.getElementById(`lesson-${Math.min(goTo, list.videos.length)}`);
          const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
          link?.scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" });
          link?.focus({ preventScroll: true });
        }),
      );
      setGoTo(0);
    });
  }, [goTo, loadUntil]);

  // The next 50 are asked for shortly before the end of the list is reached
  useEffect(() => {
    if (!way || !started || !more || error || !end.current) return;
    const watcher = new IntersectionObserver(([entry]) => entry.isIntersecting && loadMore(), { rootMargin: "400px" });
    watcher.observe(end.current);
    return () => watcher.disconnect();
  }, [way, started, more, error, loadMore, videos.length]);

  const academic = category && modeOf(category) === "academic";
  const back = category ? `/micro-learning/category/${category.slug}?course=${playlistId}${academic ? "&mode=academic" : ""}` : null;

  const target = finished ? videos[0] : videos[nextIndex];
  const href =
    openHere && target?.id === openHere
      ? way.current.href
      : target && `/micro-learning/video/${target.id}?list=${playlistId}`;
  const action = finished ? "Watch again" : begun ? "Continue" : "Start";

  return (
    <div className="ml-page">
      {back ? (
        <Link href={back} className="ml-back">
          <ArrowLeft size={16} aria-hidden="true" /> {category.name}
        </Link>
      ) : (
        <button type="button" className="ml-back" onClick={() => router.back()}>
          <ArrowLeft size={16} aria-hidden="true" /> Back
        </button>
      )}

      <header className={styles.head}>
        <div className={styles.about}>
          <h1 className={styles.title}>{info?.snippet.title ?? "Your lessons"}</h1>
          {info && <p className={styles.teacher}>{info.snippet.channelTitle}</p>}
          {way && total > 0 && (
            <p className={styles.count}>
              {doneCount} of {total} lesson{total === 1 ? "" : "s"} done
            </p>
          )}
        </div>
        {way && (href ? (
          <Link href={href} className="ml-button">
            {action}
            <span className="sr-only">: {target.snippet.title}</span>
          </Link>
        ) : (
          !error && total > 0 && <button type="button" className="ml-button" disabled>{action}</button>
        ))}
      </header>

      {!started && !error && (
        <div role="status">
          <p className="sr-only">Loading the lessons</p>
          <span className="ml-quiet" style={{ height: 130, margin: "24px 0" }} />
          {[1, 2, 3, 4].map((n) => (
            <span key={n} className="ml-quiet" style={{ height: 64, marginTop: 12 }} />
          ))}
        </div>
      )}

      {error && !videos.length && (
        <div className="ml-note" role="alert">
          <p>{error}</p>
          <button
            type="button"
            className="ml-button"
            onClick={() => {
              setAttempt((n) => n + 1);
              loadMore();
            }}
          >
            Try again
          </button>
        </div>
      )}

      {started && !more && !videos.length && !error && (
        <div className="ml-note">
          <p>This course has no lessons yet.</p>
        </div>
      )}

      {way && videos.length > 0 && (
        <>
          <Recording
            videos={videos}
            total={total}
            size={size}
            page={page}
            onPage={setChosen}
            stateOf={stateOf}
            next={finished ? -1 : nextIndex}
            fresh={fresh}
            playlistId={playlistId}
          />

          <div className={styles.listTop}>
            <h2>Lessons</h2>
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
                <button type="submit" disabled={goTo > 0}>Go</button>
              </form>
            )}
          </div>
          <ol className={styles.list} aria-label="Lessons">
            {videos.map((video, i) => (
              <Fragment key={video.id}>
                {total > 50 && i % 50 === 0 && (
                  <li className={styles.group}>
                    <h3>Lessons {i + 1}–{Math.min(i + 50, total)}</h3>
                  </li>
                )}
                <li>
                  <Lesson video={video} index={i} playlistId={playlistId} state={stateOf(video)} next={!finished && i === nextIndex} />
                </li>
              </Fragment>
            ))}
          </ol>
        </>
      )}

      {started && more && (
        <div ref={end} className={styles.more}>
          {error && videos.length > 0 && <p role="alert">{error}</p>}
          <button type="button" className="ml-button" onClick={loadMore}>Load more</button>
        </div>
      )}
    </div>
  );
}

function PlaylistPage() {
  const { playlistId } = useParams();
  return <Course key={playlistId} playlistId={playlistId} />;
}

export default function PlaylistVideos() {
  return (
    <Suspense fallback={null}>
      <PlaylistPage />
    </Suspense>
  );
}

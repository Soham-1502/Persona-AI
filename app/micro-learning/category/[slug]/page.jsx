"use client";

import Link from "next/link";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, LayoutList } from "lucide-react";
import Pip from "@/app/components/pip/Pip";
import BackButton from "@/app/components/micro-learning/BackButton";
import { authFetch } from "@/lib/auth-client";
import { clockTime } from "@/lib/duration";
import { categoryBySlug, modeOf } from "@/lib/skill-catalog";
import Arrival from "../../journey/Arrival";
import Planet from "../../journey/Planet";
import Sky from "../../journey/Sky";
import styles from "./guides.module.css";

const NONE = [];
const lessons = (n) => `${n} lesson${n === 1 ? "" : "s"}`;
const sizeLabel = (n) => (n >= 50 ? "Deep dive" : n && n <= 15 ? "Quick start" : "");
const picture = (playlist, size = "high") => playlist.snippet.thumbnails?.[size]?.url || playlist.snippet.thumbnails?.medium?.url;

/** Pip's pick comes first: a playlist that was started, otherwise the shortest with at least five lessons. */
function pickFirst(playlists, progress) {
  const started = Object.keys(progress).find((id) => playlists.some((p) => p.id === id));
  const length = (p) => p.contentDetails?.itemCount ?? 0;
  const shortest = [...playlists].sort((a, b) => length(a) - length(b));
  const pick = playlists.find((p) => p.id === started) ?? shortest.find((p) => length(p) >= 5) ?? shortest[0];
  const why = started
    ? "My pick: you've already started this one."
    : length(pick) >= 5
      ? "My pick: the shortest one with at least five lessons."
      : "My pick: a short one to begin with.";
  return { ordered: pick ? [pick, ...playlists.filter((p) => p !== pick)] : [], why };
}

/** The first three lessons of the playlist in the spotlight, asked for after half a second there. */
function useFirstLessons(id) {
  const [cache, setCache] = useState({});
  const known = Boolean(cache[id]);
  useEffect(() => {
    if (!id || known) return;
    const wait = setTimeout(() => {
      authFetch(`/api/micro-learning/playlist-details?playlistId=${encodeURIComponent(id)}`)
        .then((res) => (res.ok ? res.json() : Promise.reject()))
        .then((data) => setCache((all) => ({ ...all, [id]: data.videos.slice(0, 3) })))
        .catch(() => setCache((all) => ({ ...all, [id]: "failed" })));
    }, 500);
    return () => clearTimeout(wait);
  }, [id, known]);
  return cache;
}

function Progress({ playlist, progress }) {
  const total = playlist.contentDetails?.itemCount ?? 0;
  const done = Math.min(progress?.done ?? 0, total);
  if (!progress) return null;
  return (
    <>
      <p className={styles.facts}>{done} of {total} done</p>
      <div className={styles.bar} aria-hidden="true">
        <span style={{ transform: `scaleX(${total ? done / total : 0})` }} />
      </div>
    </>
  );
}

function Card({ playlist, progress, first, active, href }) {
  const total = playlist.contentDetails?.itemCount ?? 0;
  return (
    <article className={styles.card}>
      <div className={styles.picture}>
        <img src={picture(playlist)} alt="" loading="lazy" />
      </div>
      <div className={styles.body}>
        <h2>{playlist.snippet.title}</h2>
        <p className={styles.teacher}>{playlist.snippet.channelTitle}</p>
        <p className={styles.facts}>
          {lessons(total)}
          {sizeLabel(total) && <span className={styles.tag}>{sizeLabel(total)}</span>}
        </p>
        <Progress playlist={playlist} progress={progress} />
        <ol className={styles.first} aria-label="First lessons">
          {Array.isArray(first) ? (
            first.map((video, i) => (
              <li key={video.id}>
                <span className={styles.number}>{i + 1}</span>
                <span className={styles.name}>{video.snippet.title}</span>
                <span className={styles.time}>{clockTime(video.contentDetails.duration)}</span>
              </li>
            ))
          ) : first === "failed" ? (
            <li className={styles.teacher}>The first lessons couldn&apos;t be loaded.</li>
          ) : (
            [80, 62, 71].map((width) => <li key={width} className={styles.quiet} style={{ width: `${width}%` }} aria-hidden="true" />)
          )}
        </ol>
        {active && (
          <Link href={href} className={styles.go}>
            {progress ? "Continue" : "Start here"}
            <span className="sr-only">: {playlist.snippet.title}</span>
          </Link>
        )}
      </div>
    </article>
  );
}

function Guides({ category }) {
  const asked = useSearchParams().get("guide");
  const academic = modeOf(category) === "academic";
  const [state, setState] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const swipe = useRef(null);

  useEffect(() => {
    let gone = false;
    const playlists = authFetch(`/api/micro-learning/playlists?ids=${category.playlists.join(",")}`).then((res) =>
      res.ok ? res.json() : Promise.reject(),
    );
    const journey = authFetch("/api/micro-learning/journey")
      .then((res) => (res.ok ? res.json() : null))
      .catch(() => null);
    Promise.all([playlists, journey])
      .then(([found, way]) => {
        if (gone) return;
        const order = (p) => category.playlists.indexOf(p.id);
        const progress = way?.playlists ?? {};
        setState({ status: "ready", progress, ...pickFirst([...found].sort((a, b) => order(a) - order(b)), progress) });
      })
      .catch(() => !gone && setState({ status: "error" }));
    return () => {
      gone = true;
    };
  }, [category, attempt]);

  const guides = state.ordered ?? NONE;
  const index = Math.max(0, guides.findIndex((p) => p.id === asked));
  const current = guides[index];
  const first = useFirstLessons(current?.id);

  // The guide in the spotlight is kept in the address, so that going back returns to it
  const show = useCallback(
    (next) => {
      const playlist = guides[Math.max(0, Math.min(guides.length - 1, next))];
      if (!playlist) return;
      const url = new URL(window.location.href);
      url.searchParams.set("guide", playlist.id);
      window.history.replaceState(null, "", url);
    },
    [guides],
  );

  useEffect(() => {
    const keys = (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.target.closest?.("input, textarea, select, [role='dialog'], [data-sidebar]")) return;
      if (event.key === "ArrowLeft") show(index - 1);
      if (event.key === "ArrowRight") show(index + 1);
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [show, index]);

  const href = (playlist) => `/micro-learning/playlist/${playlist.id}?category=${category.slug}${academic ? "&mode=academic" : ""}`;

  const swipes = {
    onPointerDown: (event) => {
      swipe.current = event.pointerType === "mouse" ? null : event.clientX;
    },
    onPointerUp: (event) => {
      const from = swipe.current;
      swipe.current = null;
      if (from !== null && Math.abs(event.clientX - from) > 50) show(index + (event.clientX < from ? 1 : -1));
    },
  };

  return (
    <>
      <header className={styles.head}>
        <Planet colour={category.colour} look={category.look} Icon={category.icon} />
        <h1 className={styles.title}>
          {category.name}
          {state.status === "ready" && <span className={styles.count}> · {guides.length} guide{guides.length === 1 ? "" : "s"}</span>}
        </h1>
      </header>

      {state.status === "loading" && (
        <div className={styles.stage} aria-busy="true">
          <p className="sr-only" role="status">Loading the guides</p>
          <div className={styles.slot} data-offset="0" aria-hidden="true">
            <div className={styles.card}>
              <div className={styles.picture} />
              <div className={styles.body}>
                {[75, 45, 30, 80, 62].map((width) => <span key={width} className={styles.quiet} style={{ width: `${width}%` }} />)}
              </div>
            </div>
          </div>
        </div>
      )}

      {state.status === "error" && (
        <div className={styles.note} role="alert">
          <Pip mood="oops" size={88} />
          <p>The guides couldn&apos;t be loaded.</p>
          <button
            type="button"
            className={styles.retry}
            onClick={() => {
              setState({ status: "loading" });
              setAttempt((n) => n + 1);
            }}
          >
            Try again
          </button>
        </div>
      )}

      {state.status === "ready" && !current && (
        <div className={styles.note}>
          <Pip mood="think" size={88} />
          <p>There are no guides on this planet yet.</p>
        </div>
      )}

      {current && (
        <>
          <div className={styles.pip}>
            <Pip size={64} mood={index === 0 ? "talk" : "hello"} />
            <p className={styles.say}>{index === 0 ? state.why : "My pick is the first one in the row."}</p>
          </div>

          <section aria-roledescription="carousel" aria-label="Guides">
            <div className={styles.stage} {...swipes}>
              {guides.map((playlist, i) => {
                const offset = i - index;
                if (Math.abs(offset) > 2) return null;
                return (
                  <div
                    key={playlist.id}
                    className={styles.slot}
                    data-offset={offset}
                    data-far={Math.abs(offset) > 1 || undefined}
                    style={{ "--offset": offset }}
                  >
                    <div inert={offset !== 0} style={{ height: "100%" }}>
                      <Card playlist={playlist} progress={state.progress[playlist.id]} first={first[playlist.id]} active={offset === 0} href={href(playlist)} />
                    </div>
                    {Math.abs(offset) === 1 && (
                      <button type="button" className={styles.choose} aria-label={`Show ${playlist.snippet.title}`} onClick={() => show(i)} />
                    )}
                  </div>
                );
              })}
            </div>

            <div className={styles.controls}>
              <button type="button" className={styles.arrow} aria-label="Previous guide" disabled={index === 0} onClick={() => show(index - 1)}>
                <ChevronLeft size={20} aria-hidden="true" />
              </button>
              <p className={styles.position} aria-hidden="true">{index + 1} / {guides.length}</p>
              <p className="sr-only" role="status">Guide {index + 1} of {guides.length}: {current.snippet.title}</p>
              <button type="button" className={styles.arrow} aria-label="Next guide" disabled={index === guides.length - 1} onClick={() => show(index + 1)}>
                <ChevronRight size={20} aria-hidden="true" />
              </button>
              {guides.length > 1 && (
                <button type="button" className={styles.all} aria-expanded={showAll} onClick={() => setShowAll((open) => !open)}>
                  <LayoutList size={18} aria-hidden="true" />
                  {showAll ? "Hide list" : "See all"}
                </button>
              )}
            </div>
          </section>

          {showAll && (
            <ul className={styles.list}>
              {guides.map((playlist) => {
                const total = playlist.contentDetails?.itemCount ?? 0;
                const done = state.progress[playlist.id]?.done;
                return (
                  <li key={playlist.id}>
                    <Link href={href(playlist)}>
                      <img src={picture(playlist, "medium")} alt="" loading="lazy" />
                      <span>
                        <strong>{playlist.snippet.title}</strong>
                        <small>
                          {[playlist.snippet.channelTitle, lessons(total), sizeLabel(total), done !== undefined && `${done} done`].filter(Boolean).join(" · ")}
                        </small>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </>
  );
}

function CategoryPage() {
  const { slug } = useParams();
  const category = categoryBySlug(slug);
  const back = `/micro-learning${category && modeOf(category) === "academic" ? "?mode=academic" : ""}`;

  return (
    <div className={styles.page} style={{ "--colour": category?.colour ?? "var(--primary)" }}>
      <Sky />
      <Arrival />
      <BackButton target={back} />
      {category ? (
        <>
          <div className={styles.horizon} aria-hidden="true" />
          <Guides key={slug} category={category} />
        </>
      ) : (
        <div className={styles.note} style={{ paddingTop: 140 }}>
          <Pip mood="think" size={96} />
          <h1 className={styles.title}>That planet isn&apos;t on the map</h1>
          <Link href="/micro-learning" className={styles.retry}>Back to the galaxy</Link>
        </div>
      )}
    </div>
  );
}

export default function CategoryPlaylistsPage() {
  return (
    <Suspense fallback={null}>
      <CategoryPage />
    </Suspense>
  );
}

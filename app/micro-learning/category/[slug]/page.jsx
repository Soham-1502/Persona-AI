"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { setVoice } from "@/app/components/micro-learning/voice";
import { authFetch } from "@/lib/auth-client";
import { clockTime } from "@/lib/duration";
import { categoryBySlug, modeOf } from "@/lib/skill-catalog";
import styles from "./skill.module.css";

const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const sizeLabel = (n) => (n >= 50 ? "In depth" : n && n <= 15 ? "Short" : "");
const lengthOf = (playlist) => playlist.contentDetails?.itemCount ?? 0;
const picture = (playlist, size = "high") => playlist.snippet.thumbnails?.[size]?.url || playlist.snippet.thumbnails?.medium?.url;

/** The course to feature first: one that was started, otherwise the shortest with at least five lessons. */
function pickFirst(playlists, progress) {
  const started = Object.keys(progress).find((id) => playlists.some((p) => p.id === id));
  const shortest = [...playlists].sort((a, b) => lengthOf(a) - lengthOf(b));
  return playlists.find((p) => p.id === started) ?? shortest.find((p) => lengthOf(p) >= 5) ?? shortest[0];
}

/** The first three lessons of the featured course, asked for after half a second there. */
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
  return cache[id];
}

function Featured({ playlist, progress, label, href, onOpen }) {
  const first = useFirstLessons(playlist.id);
  const total = lengthOf(playlist);
  return (
    <section className={styles.featured} aria-label="Featured course">
      <img className={styles.picture} src={picture(playlist)} alt="" />
      <div className={styles.info}>
        <p className={styles.label}>{label}</p>
        <h2 className={styles.name}>{playlist.snippet.title}</h2>
        <p className={styles.meta}>
          {[playlist.snippet.channelTitle, count(total, "lesson"), progress && `${Math.min(progress.done, total)} done`].filter(Boolean).join(" · ")}
        </p>
        <ol className={styles.first} aria-label="First lessons">
          {Array.isArray(first) ? (
            first.map((video, i) => (
              <li key={video.id}>
                <span>{i + 1}</span>
                <span>{video.snippet.title}</span>
                <span>{clockTime(video.contentDetails.duration)}</span>
              </li>
            ))
          ) : first === "failed" ? (
            <li>The first lessons couldn&apos;t be loaded.</li>
          ) : (
            [80, 62, 71].map((width) => (
              <li key={width} aria-hidden="true">
                <span className="ml-quiet" style={{ width: `${width}%`, height: 10 }} />
              </li>
            ))
          )}
        </ol>
        <Link href={href} className="ml-button" onClick={onOpen}>
          {progress ? "Continue" : "Start"}
          <span className="sr-only">: {playlist.snippet.title}</span>
        </Link>
      </div>
    </section>
  );
}

function Courses({ category }) {
  const asked = useSearchParams().get("course");
  const academic = modeOf(category) === "academic";
  const [state, setState] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [pointed, setPointed] = useState(null);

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
        const courses = [...found].sort((a, b) => order(a) - order(b));
        const progress = way?.playlists ?? {};
        setState({ status: "ready", progress, courses, pick: pickFirst(courses, progress) });
      })
      .catch(() => !gone && setState({ status: "error" }));
    return () => {
      gone = true;
    };
  }, [category, attempt]);

  const { status, courses = [], progress = {}, pick } = state;
  const featured = courses.find((p) => p.id === (pointed ?? asked)) ?? pick;
  const href = (playlist) => `/micro-learning/playlist/${playlist.id}?category=${category.slug}${academic ? "&mode=academic" : ""}`;

  // The chosen course is kept in the address, so that going back features it again
  const remember = (playlist) => {
    const url = new URL(window.location.href);
    url.searchParams.set("course", playlist.id);
    window.history.replaceState(null, "", url);
  };

  return (
    <>
      <p className={styles.count} role="status">
        {status === "ready" ? count(courses.length, "course") : status === "loading" ? "Loading the courses…" : ""}
      </p>

      {status === "loading" && (
        <div aria-hidden="true">
          <div className={styles.featured}>
            <span className={`ml-quiet ${styles.picture}`} />
            <div className={styles.info}>
              {[30, 75, 45, 90, 82, 86].map((width) => (
                <span key={width} className="ml-quiet" style={{ width: `${width}%`, height: 14, marginBottom: 18 }} />
              ))}
            </div>
          </div>
          <p className={styles.heading}>All courses</p>
          <ul className={styles.list}>
            {[1, 2, 3, 4, 5].map((n) => (
              <li key={n} className={styles.row}>
                <span className="ml-quiet" style={{ width: "60%", height: 16, margin: "4px 0" }} />
              </li>
            ))}
          </ul>
        </div>
      )}

      {status === "error" && (
        <div className="ml-note" role="alert">
          <p>The courses couldn&apos;t be loaded.</p>
          <button
            type="button"
            className="ml-button"
            onClick={() => {
              setState({ status: "loading" });
              setAttempt((n) => n + 1);
            }}
          >
            Try again
          </button>
        </div>
      )}

      {status === "ready" && !featured && (
        <div className="ml-note">
          <p>There are no courses for this skill yet.</p>
        </div>
      )}

      {featured && (
        <div className={styles.appear}>
          <Featured
            playlist={featured}
            progress={progress[featured.id]}
            label={
              featured === pick
                ? progress[pick.id]
                  ? "Continue where you left off"
                  : "A good first course"
                : `Course ${courses.indexOf(featured) + 1} of ${courses.length}`
            }
            href={href(featured)}
            onOpen={() => remember(featured)}
          />
          <h2 className={styles.heading}>All courses</h2>
          <ol className={styles.list}>
            {courses.map((playlist, i) => {
              const total = lengthOf(playlist);
              const done = Math.min(progress[playlist.id]?.done ?? 0, total);
              return (
                <li key={playlist.id}>
                  <Link
                    href={href(playlist)}
                    className={styles.row}
                    data-active={playlist === featured || undefined}
                    onPointerEnter={(event) => event.pointerType === "mouse" && setPointed(playlist.id)}
                    onFocus={(event) => event.target.matches(":focus-visible") && setPointed(playlist.id)}
                    onClick={() => remember(playlist)}
                  >
                    <span className={styles.number}>{String(i + 1).padStart(2, "0")}</span>
                    <img className={styles.thumb} src={picture(playlist, "medium")} alt="" loading="lazy" />
                    <span className={styles.what}>
                      <strong>{playlist.snippet.title}</strong>
                      <small>{[playlist.snippet.channelTitle, count(total, "lesson"), sizeLabel(total)].filter(Boolean).join(" · ")}</small>
                    </span>
                    <span className={styles.teacher}>{playlist.snippet.channelTitle}</span>
                    <span className={styles.kind}>{sizeLabel(total)}</span>
                    <span className={styles.length}>{count(total, "lesson")}</span>
                    {progress[playlist.id] && (
                      <span className={styles.share} style={{ transform: `scaleX(${total ? Math.max(done / total, 0.03) : 0})` }}>
                        <span className="sr-only">Started, {done} of {total} done</span>
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </>
  );
}

function SkillPage() {
  const { slug } = useParams();
  const category = categoryBySlug(slug);
  const back = `/micro-learning${category && modeOf(category) === "academic" ? "?mode=academic" : ""}`;

  useEffect(() => setVoice(category?.voice), [category]);

  return (
    <div className="ml-page">
      <Link href={back} className="ml-back">
        <ArrowLeft size={16} aria-hidden="true" /> All skills
      </Link>
      {category ? (
        <>
          <h1 className={styles.title}>{category.name}</h1>
          <p className={styles.intro}>{category.text}</p>
          <Courses key={slug} category={category} />
        </>
      ) : (
        <div className="ml-note">
          <h1 className={styles.title}>That skill doesn&apos;t exist</h1>
          <Link href="/micro-learning" className="ml-button">Back to all skills</Link>
        </div>
      )}
    </div>
  );
}

export default function CategoryPlaylistsPage() {
  return (
    <Suspense fallback={null}>
      <SkillPage />
    </Suspense>
  );
}

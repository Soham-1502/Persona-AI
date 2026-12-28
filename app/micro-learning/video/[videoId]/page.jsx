"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { authFetch } from "@/lib/auth-client";
import { CATEGORIES, categoryOfPlaylist, isCatalogPlaylist } from "@/lib/skill-catalog";
import { usePlaylist } from "@/lib/use-playlist";
import { useNotes } from "@/lib/use-notes";
import { clockTime } from "@/lib/duration";
import { around, clock } from "@/lib/video-lesson";
import Lesson from "../../Lesson";
import About from "./About";
import Notes from "./Notes";
import Timeline from "./Timeline";
import { usePlayer } from "./use-player";
import { useQuizPreparation } from "./use-quiz-preparation";
import { useResume } from "./use-resume";
import styles from "./video.module.css";

// Where Space and the arrows already mean something: controls, and areas that scroll with the keyboard
const KEEPS_ITS_KEYS = [
  "button", "a[href]", "input", "textarea", "select", "summary", '[tabindex="0"]',
  '[contenteditable]:not([contenteditable="false"])',
  ...["button", "link", "menu", "menuitem", "tab", "tablist", "slider", "dialog", "alertdialog", "listbox", "textbox"]
    .map((role) => `[role="${role}"]`),
].join(", ");
const TYPING = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';

const TABS = [["lessons", "Lessons"], ["notes", "Notes"]];

function saveWatched(videoId, playlistId) {
  authFetch("/api/micro-learning/journey", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ videoId, playlistId: isCatalogPlaylist(playlistId) ? playlistId : undefined }),
  }).catch(() => {});
}

/** The course's name, and which lessons were watched or done. */
function useCourse(playlistId) {
  const [info, setInfo] = useState(null);
  const [way, setWay] = useState(null);
  useEffect(() => {
    if (!playlistId) return;
    const read = (url) => authFetch(url).then((res) => (res.ok ? res.json() : Promise.reject()));
    const id = encodeURIComponent(playlistId);
    read(`/api/micro-learning/playlists?ids=${id}`).then((found) => setInfo(found[0] ?? null)).catch(() => {});
    read(`/api/micro-learning/journey?playlistId=${id}`).then(setWay).catch(() => {});
  }, [playlistId]);
  return { info, way };
}

function VideoLesson({ videoId, playlistId }) {
  const playlist = usePlaylist(playlistId);
  const { videos, started, more, loadMore, loadUntil, error: listError } = playlist;
  const { info, way } = useCourse(playlistId);
  const book = useNotes(videoId);
  const [details, setDetails] = useState(null); // false when they couldn't be loaded
  const [tab, setTab] = useState(playlistId ? "lessons" : "notes");
  const [all, setAll] = useState(false);
  const fieldRef = useRef(null);
  const tabsRef = useRef(null);

  const { hostRef, player, playing, ended, finished, broken, seek, toggle, now } = usePlayer(videoId, () => saveWatched(videoId, playlistId));

  const index = videos.findIndex((video) => video.id === videoId);
  const title = details?.title || videos[index]?.snippet.title || "";
  const teacher = videos[index]?.snippet.videoOwnerChannelTitle || info?.snippet.channelTitle;
  const total = started && !more ? videos.length : Math.max(videos.length, info?.contentDetails?.itemCount ?? 0);
  const next = index >= 0 ? videos[index + 1] : null;
  const nextHref = next && `/micro-learning/video/${next.id}?list=${playlistId}`;
  const nextPicture = next && (next.snippet.thumbnails?.high?.url || next.snippet.thumbnails?.medium?.url);
  const quizHref = `/micro-learning/quiz?videoId=${videoId}${playlistId ? `&list=${encodeURIComponent(playlistId)}` : ""}`;

  const quiz = useQuizPreparation(player, videoId);
  const resumed = useResume(player, { videoId, playlistId, title });
  const [hideResumed, setHideResumed] = useState(false);

  useEffect(() => {
    authFetch(`/api/micro-learning/video-details?videoId=${encodeURIComponent(videoId)}`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`Video fetch failed: ${res.status}`))))
      .then((item) => {
        setDetails({ title: item.title, description: item.description || "" });
        // The quiz and speaking pages carry this on as the lesson's name
        if (item.title) localStorage.setItem("ml_videoTitle", item.title);
      })
      .catch((error) => {
        console.error("Video details error:", error);
        setDetails(false);
      });
  }, [videoId]);

  // Transcripts were once kept in the browser, where they could fill all the space it gives a site
  useEffect(() => {
    try {
      Object.keys(localStorage)
        .filter((key) => key.startsWith("transcript_"))
        .forEach((key) => localStorage.removeItem(key));
    } catch { /* storage is off */ }
  }, []);

  // A lesson further down a long playlist: read on until the list shows it, and the one after it
  useEffect(() => {
    if (playlistId && started && index < 0) loadUntil((list) => list.some((video) => video.id === videoId));
    else if (index >= 0 && index === videos.length - 1 && more) loadMore();
  }, [playlistId, started, index, videos.length, more, videoId, loadUntil, loadMore]);

  const addNote = useCallback(() => {
    setTab("notes");
    // The tab has to be open before its field can be used
    requestAnimationFrame(() => fieldRef.current?.focus());
  }, []);

  // Space plays and pauses, the arrows move 5 seconds, N writes a note
  useEffect(() => {
    const onKey = (e) => {
      // Keys that something else has used, and shortcuts of the browser, are left alone
      if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key.toLowerCase() === "n" && !e.target.closest?.(TYPING)) {
        e.preventDefault();
        addNote();
        return;
      }
      if (!player || e.target.closest?.(KEEPS_ITS_KEYS)) return;
      if (e.key === " ") toggle();
      else if (e.key === "ArrowLeft") seek(now() - 5);
      else if (e.key === "ArrowRight") seek(now() + 5);
      else return;
      e.preventDefault(); // no page scroll
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [player, toggle, seek, now, addNote]);

  const tabKeys = (event) => {
    const at = TABS.findIndex(([key]) => key === tab);
    const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: TABS.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    const [key] = TABS[(to + TABS.length) % TABS.length];
    setTab(key);
    tabsRef.current.querySelector(`#tab-${key}`).focus();
  };

  const goTo = (seconds) => {
    seek(seconds);
    player?.playVideo();
  };

  const category = playlistId ? categoryOfPlaylist(playlistId) : null;
  const done = new Set(way?.done);
  const watched = new Set(way?.watched);
  if (finished) watched.add(videoId);
  const range = all || index < 0 ? { start: 0, end: all ? videos.length : Math.min(5, videos.length) } : around(videos.length, index);

  const quizLine = quiz.failed
    ? quiz.error
    : quiz.preparing
      ? "We're preparing your quiz. This can take a few minutes."
      : !finished
        ? "The quiz opens when the lesson ends."
        : quiz.ready
          ? "Your quiz is ready."
          : "We're preparing your quiz. This can take a few minutes.";

  const takeQuiz = finished && quiz.ready && <Link href={quizHref} className="ml-button">Take the quiz</Link>;
  const nextLesson = (className) => nextHref && <Link href={nextHref} className={className}>Next lesson</Link>;

  return (
    <div className={`ml-page ${styles.page}`}>
      <div className={styles.top}>
        <Link href={playlistId ? `/micro-learning/playlist/${playlistId}` : "/micro-learning"} className="ml-back">
          <ArrowLeft size={16} aria-hidden="true" />
          <span>{playlistId ? (info?.snippet.title ?? "Back to the course") : "Micro-Learning"}</span>
        </Link>
        {index >= 0 && total > 0 && <p>Lesson {index + 1} of {total}</p>}
      </div>

      <div className={styles.stage} data-over={ended || broken || undefined}>
        {/* YouTube's own controls stay usable: nothing lies over the player */}
        <div ref={hostRef} className={styles.player} />
        {broken ? (
          <div className={styles.end} role="alert">
            <h2>This video can&apos;t be played here</h2>
            <div className={styles.actions}>
              <a href={`https://www.youtube.com/watch?v=${videoId}`} target="_blank" rel="noopener noreferrer" className="ml-button">
                Watch on YouTube
              </a>
              {nextLesson(styles.ghost)}
            </div>
          </div>
        ) : (
          ended && (
            <div className={styles.end} data-next={nextHref ? true : undefined}>
              <div className={styles.over}>
                <h2>Lesson finished</h2>
                <p>{quizLine}</p>
                {quiz.failed && quiz.canRetry && <button type="button" className={styles.link} onClick={quiz.retry}>Try again</button>}
                <div className={styles.actions}>
                  {takeQuiz}
                  <button type="button" className={styles.ghost} onClick={() => goTo(0)}>Watch again</button>
                </div>
              </div>
              {nextHref && (
                <Link href={nextHref} className={styles.upNext}>
                  <span>Next lesson</span>
                  {/* eslint-disable-next-line @next/next/no-img-element -- a YouTube thumbnail, as in the lesson lists */}
                  {nextPicture && <img src={nextPicture} alt="" />}
                  <strong>{next.snippet.title}</strong>
                  <small>{clockTime(next.contentDetails?.duration)}</small>
                </Link>
              )}
            </div>
          )
        )}
      </div>

      {!broken && (
        <Timeline
          player={player}
          playing={playing}
          voice={(category ?? CATEGORIES[0]).voice}
          notes={book.notes}
          onSeek={seek}
          onToggle={toggle}
          onAddNote={addNote}
        />
      )}

      <div className={styles.below}>
        <div className={styles.main}>
          <header>
            <h1 className={styles.title}>{title || "Loading the lesson…"}</h1>
            {teacher && <p className={styles.teacher}>{teacher}</p>}
          </header>

          <div className={styles.quizLine}>
            {/* Read out once when it changes. After the video it is shown on the end page. */}
            <p aria-live="polite" className={ended ? "sr-only" : undefined}>{quizLine}</p>
            {quiz.failed && quiz.canRetry && !ended && <button type="button" className={styles.link} onClick={quiz.retry}>Try again</button>}
          </div>

          {/* Once the video has ended, its end page holds these */}
          {!ended && !broken && (
            <div className={styles.actions}>
              {nextLesson(finished && quiz.ready ? styles.ghost : "ml-button")}
              {takeQuiz}
            </div>
          )}

          {resumed > 0 && !hideResumed && (
            <p className={styles.resumed} role="status">
              Continued at {clock(resumed)}
              <button
                type="button"
                className={styles.link}
                onClick={() => {
                  goTo(0);
                  setHideResumed(true);
                }}
              >
                Start from the beginning
              </button>
            </p>
          )}

          <section className={styles.description} aria-labelledby="about">
            <h2 id="about">About</h2>
            <About description={details && details.description} onSeek={goTo} />
          </section>
        </div>

        <div className={styles.side}>
          <div className={styles.tabs} role="tablist" aria-label="About this lesson" ref={tabsRef} onKeyDown={tabKeys}>
            {TABS.map(([key, name]) => (
              <button
                key={key}
                id={`tab-${key}`}
                type="button"
                role="tab"
                aria-selected={tab === key}
                aria-controls={`panel-${key}`}
                tabIndex={tab === key ? 0 : -1}
                onClick={() => setTab(key)}
              >
                {name}
                {key === "notes" && book.notes.length > 0 && ` (${book.notes.length})`}
              </button>
            ))}
          </div>

          {/* Both stay on the page, so that a text being written isn't lost */}
          <section id="panel-lessons" role="tabpanel" aria-labelledby="tab-lessons" hidden={tab !== "lessons"} className={styles.panel}>
            {!playlistId && <p className={styles.quiet}>This lesson isn&apos;t part of a course.</p>}
            {playlistId && !started && !listError && <p className={styles.quiet} role="status">Loading the lessons…</p>}
            {listError && (
              <p className={styles.quiet} role="alert">
                {listError} <button type="button" className={styles.link} onClick={loadMore}>Try again</button>
              </p>
            )}
            {videos.length > 0 && (
              <ol className={styles.lessons} aria-label="Lessons">
                {videos.slice(range.start, range.end).map((video, i) => (
                  <li key={video.id}>
                    <Lesson
                      video={video}
                      index={range.start + i}
                      playlistId={playlistId}
                      state={done.has(video.id) ? "done" : watched.has(video.id) ? "watched" : "new"}
                      playing={video.id === videoId}
                    />
                  </li>
                ))}
              </ol>
            )}
            <div className={styles.listMore}>
              {(videos.length > 5 || more) && videos.length > 0 && (
                <button type="button" className={styles.link} aria-expanded={all} onClick={() => setAll(!all)}>
                  {all ? "Show fewer lessons" : "Show all lessons"}
                </button>
              )}
              {all && more && <button type="button" className={styles.ghost} onClick={loadMore}>Load more</button>}
            </div>
          </section>

          <section id="panel-notes" role="tabpanel" aria-labelledby="tab-notes" hidden={tab !== "notes"} className={styles.panel}>
            <Notes videoId={videoId} title={title} book={book} player={player} now={now} onSeek={goTo} fieldRef={fieldRef} />
          </section>
        </div>
      </div>
    </div>
  );
}

export default function VideoPlayerPage() {
  const { videoId } = useParams();
  const list = useSearchParams().get("list");
  // Old links can say "null" where there is no course
  const playlistId = list && list !== "null" && list !== "undefined" ? list : null;
  // Another video is another lesson: everything starts afresh
  return <VideoLesson key={`${videoId}:${playlistId}`} videoId={videoId} playlistId={playlistId} />;
}

"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import Highlighter from "react-highlight-words";
import SessionRewards from "@/app/components/pip/SessionRewards";
import { usePlaylist } from "@/lib/use-playlist";
import Question from "../Question";
import flow from "../flow.module.css";
import styles from "./result.module.css";

/** The explanation's result, as the speaking round left it for this tab. */
function savedResult() {
  try {
    const saved = JSON.parse(sessionStorage.getItem("articulationResult"));
    if (!saved?.analysis) return null;
    return {
      ...saved,
      videoId: saved.videoId || localStorage.getItem("ml_videoId"),
      playlistId: saved.playlistId ?? localStorage.getItem("ml_playlistId"),
      quizXp: Number(localStorage.getItem("mainMcqPoints") || "0"),
    };
  } catch (error) {
    console.error("Failed to read the saved result:", error);
    return null;
  }
}

/** The words a marker like "Filler: 'um'" points at. */
const marked = (marker) => marker.match(/['"“”]([^'"“”]+)['"“”]/)?.[1] ?? marker.split(/:\s*/)[1]?.trim() ?? "";

const verdictOf = (accuracy) =>
  accuracy < 50 ? "There's more of it to explain." : accuracy >= 90 ? "You explained it very well." : "A solid explanation.";

/** Said once the extra questions are answered: what the two results show together. */
function bothVerdict(questions, accuracy) {
  if (questions < 40 && accuracy < 40) return "Both the ideas and the telling need another go. Watch the lesson again.";
  if (questions >= 70 && accuracy < 50) return "You know the ideas. Work on how you tell them.";
  if (questions < 50 && accuracy >= 50) return "You tell it fluently, but some ideas don't match the lesson.";
  return "Your explanation and your answers match well.";
}

export default function ArticulationResults() {
  const [result, setResult] = useState(undefined); // undefined until this browser was asked
  const [answers, setAnswers] = useState({});
  const [checked, setChecked] = useState(false);

  useEffect(() => setResult(savedResult()), []);

  const playlistId = result?.playlistId || null;
  const videoId = result?.videoId;
  const { videos, started, loadUntil } = usePlaylist(playlistId);
  const index = videos.findIndex((video) => video.id === videoId);
  const next = index >= 0 ? videos[index + 1] : null;

  useEffect(() => {
    if (!started || !videoId) return;
    // Read on until the lesson after this one is there
    loadUntil((list) => {
      const at = list.findIndex((video) => video.id === videoId);
      return at >= 0 && at < list.length - 1;
    });
  }, [started, videoId, loadUntil]);

  if (result === undefined) return <p className="ml-page ml-note" role="status">Getting your result…</p>;

  const allSkills = (
    <Link href="/micro-learning" className={flow.link}>All skills</Link>
  );

  if (!result) {
    return (
      <div className="ml-page">
        <div className={`${flow.column} ml-note`}>
          <p>There&apos;s no result yet. Explain a lesson first.</p>
          {allSkills}
        </div>
      </div>
    );
  }

  const { accuracy, linguisticMarkers: markers = [], feedback, diagnosticMCQs: extra = [], advancedRecommendations: tips = [] } = result.analysis;
  const askMore = accuracy < 60 && extra.length > 0;
  const right = extra.filter((question, i) => answers[i] === question.answer).length;
  const course = playlistId ? `/micro-learning/playlist/${playlistId}` : null;

  return (
    <div className="ml-page">
      <div className={flow.column}>
        <Link href={course ?? "/micro-learning"} className="ml-back">
          <ArrowLeft size={16} aria-hidden="true" /> {course ? "Back to the course" : "Micro-Learning"}
        </Link>
        <h1 className={flow.title}>You explained {accuracy}% of it</h1>
        <p className={flow.lead}>{verdictOf(accuracy)}</p>
        <p className={flow.quiet}>Quiz +{result.quizXp} XP · Speaking +{result.xpEarned || 0} XP</p>

        <section className={flow.section}>
          <h2>What went well and what to improve</h2>
          <p>{feedback || "There is no written feedback this time."}</p>
        </section>

        <section className={flow.section}>
          <h2>Your words</h2>
          <p>
            <Highlighter searchWords={markers.map(marked).filter(Boolean)} autoEscape textToHighlight={result.userText || ""} highlightClassName={styles.mark} />
          </p>
          {markers.length > 0 ? (
            <div className={styles.marks}>
              Underlined: repeated words, fillers, and words that didn&apos;t fit.
              <ul>
                {markers.map((marker) => (
                  <li key={marker}>{marker}</li>
                ))}
              </ul>
            </div>
          ) : (
            <p className={styles.marks}>No repeated words, fillers or misplaced words were found.</p>
          )}
        </section>

        {tips.length > 0 && (
          <section className={flow.section}>
            <h2>Try this next</h2>
            <ol className={styles.tips}>
              {tips.slice(0, 3).map((tip) => (
                <li key={tip}>{tip}</li>
              ))}
            </ol>
          </section>
        )}

        {askMore && (
          <section className={`${flow.section} ${styles.extra}`}>
            <h2>A few more questions</h2>
            {extra.map((question, i) => (
              <div key={i}>
                <h3>{question.question}</h3>
                <Question
                  name={`extra-${i}`}
                  label={question.question}
                  options={Object.entries(question.options)}
                  value={answers[i]}
                  right={checked ? question.answer : undefined}
                  onChoose={(key) => setAnswers((held) => ({ ...held, [i]: key }))}
                />
              </div>
            ))}
            {checked ? (
              <p role="status">
                {right} of {extra.length} right. {bothVerdict((right / extra.length) * 100, accuracy)}
              </p>
            ) : (
              <div className={flow.row}>
                <button type="button" className={flow.ghost} disabled={Object.keys(answers).length < extra.length} onClick={() => setChecked(true)}>
                  Check my answers
                </button>
              </div>
            )}
          </section>
        )}

        <SessionRewards className="mt-12 !border-0 !bg-transparent !p-0" />

        <div className={flow.next}>
          {next ? (
            <Link href={`/micro-learning/video/${next.id}?list=${playlistId}`} className="ml-button">Next lesson</Link>
          ) : (
            <Link href={course ?? "/micro-learning"} className="ml-button">{course ? "Back to the course" : "Choose a skill"}</Link>
          )}
          {allSkills}
        </div>
      </div>
    </div>
  );
}

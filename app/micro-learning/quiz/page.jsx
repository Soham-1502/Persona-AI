"use client";

import Link from "next/link";
import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import SessionRewards from "@/app/components/pip/SessionRewards";
import { authFetch, isAuthenticated } from "@/lib/auth-client";
import { pipSay } from "@/lib/pip";
import { quizState, restoreQuiz } from "@/lib/quiz-session";
import Question from "../Question";
import flow from "../flow.module.css";
import QuestionLine from "./QuestionLine";
import styles from "./quiz.module.css";

const SESSION = "/api/micro-learning/active-session";
const newSessionId = () => `ml_q_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;

// One save after the other, so that an older state can never arrive last
function postQuiz(queue, quiz) {
  if (!isAuthenticated()) return;
  const videoTitle = localStorage.getItem("ml_videoTitle") || "Micro-Learning Quiz";
  const body = JSON.stringify({
    sessionId: quiz.sessionId,
    gameType: "mcq",
    title: videoTitle,
    questions: quiz.questions,
    questionsAnswered: Object.keys(quiz.answers).length + quiz.skipped.size,
    quizState: quizState({ ...quiz, videoTitle }),
  });
  queue.current = queue.current
    .then(() => authFetch(SESSION, { method: "POST", headers: { "Content-Type": "application/json" }, body }))
    .catch((error) => console.error("Failed to save the quiz:", error));
}

function Quiz() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [quiz, setQuiz] = useState(() => ({
    videoId: searchParams.get("videoId"),
    playlistId: searchParams.get("list"),
    sessionId: newSessionId(),
    questions: [],
    answers: {},
    skipped: new Set(),
    currentIndex: 0,
    maxReached: 0,
  }));
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [results, setResults] = useState(null); // { list, xp } once the server has graded
  const [sending, setSending] = useState(false);
  const [startTime] = useState(() => Date.now());
  const saving = useRef(Promise.resolve());
  const heading = useRef(null);
  const moved = useRef(false);

  const { videoId, playlistId, sessionId, questions, answers, skipped, currentIndex, maxReached } = quiz;

  const save = (next) => postQuiz(saving, next);

  const change = (changes) => {
    const next = { ...quiz, ...changes };
    setQuiz(next);
    save(next);
  };

  // Go on with the saved quiz, otherwise get a new one
  useEffect(() => {
    let current = true;
    const asked = searchParams.get("videoId");
    const load = async () => {
      try {
        if (isAuthenticated()) {
          const data = await (await authFetch(SESSION)).json();
          const saved = restoreQuiz(data?.session, asked);
          if (saved) {
            if (current) setQuiz((held) => ({ ...held, ...saved, playlistId: saved.playlistId ?? held.playlistId }));
            return;
          }
        }
      } catch (error) {
        console.error("Failed to load the saved quiz:", error);
      }
      if (!asked) throw new Error("Open a lesson first to get its quiz.");
      const res = await authFetch(`/api/micro-learning/mcq?videoId=${encodeURIComponent(asked)}`);
      const data = await res.json();
      if (!data.success || !data.mcqs?.length) throw new Error(data.message);
      if (!current) return;
      const fresh = {
        videoId: asked,
        playlistId: searchParams.get("list"),
        sessionId: newSessionId(),
        questions: data.mcqs,
        answers: {},
        skipped: new Set(),
        currentIndex: 0,
        maxReached: 0,
      };
      setQuiz(fresh);
      // Saved at once, so that it can be taken up again before anything is answered
      postQuiz(saving, fresh);
    };
    load()
      .catch((error) => {
        console.error("Quiz fetch error:", error);
        if (current) setProblem(error.message || "Your questions couldn't be loaded.");
      })
      .finally(() => current && setLoading(false));
    return () => {
      current = false;
    };
  }, [searchParams, attempt]);

  // After moving, the new question is read out
  useEffect(() => {
    if (moved.current) heading.current?.focus();
    moved.current = false;
  }, [currentIndex]);

  const choose = (option) => {
    const nextSkipped = new Set(skipped);
    nextSkipped.delete(currentIndex);
    change({ answers: { ...answers, [currentIndex]: option }, skipped: nextSkipped });
  };

  const goTo = (index, leaving = skipped) => {
    moved.current = true;
    change({ currentIndex: index, maxReached: Math.max(maxReached, index), skipped: leaving });
  };

  const goOn = () => goTo(currentIndex + 1, Object.hasOwn(answers, currentIndex) ? skipped : new Set(skipped).add(currentIndex));

  // The server grades the quiz, saves it, and only then sends back the right answers
  const finish = async () => {
    const unanswered = new Set(skipped);
    questions.forEach((_, i) => Object.hasOwn(answers, i) || unanswered.add(i));
    setSending(true);
    try {
      const res = await authFetch("/api/micro-learning/attempt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ videoId, playlistId, sessionId, answers, timeTaken: Math.round((Date.now() - startTime) / 1000) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message);

      setQuiz((held) => ({ ...held, skipped: unanswered }));
      setResults({ list: data.results, xp: data.xpEarned });
      window.scrollTo(0, 0);
      pipSay(`${data.correctCount} of ${data.results.length} right. Read the explanations below, then say it back in your own words.`, { mood: "cheer" });
      // For the speaking round's result page
      localStorage.setItem("mainMcqPoints", String(data.xpEarned));
      // A finished quiz is no longer in progress. Waits for the last save, which would bring it back.
      await saving.current;
      if (isAuthenticated()) await authFetch(SESSION, { method: "DELETE" }).catch((error) => console.error("Failed to clear the saved quiz:", error));
    } catch (error) {
      console.error("Failed to submit quiz:", error);
      toast.error(error.message || "Could not send your answers. Please try again.");
    } finally {
      setSending(false);
    }
  };

  const speak = () => {
    localStorage.setItem("ml_sessionId", sessionId);
    localStorage.setItem("ml_videoId", videoId);
    localStorage.setItem("ml_playlistId", playlistId || "");
    router.push("/micro-learning/articulation-round");
  };

  const lesson = videoId ? `/micro-learning/video/${videoId}${playlistId ? `?list=${encodeURIComponent(playlistId)}` : ""}` : "/micro-learning";
  const back = (
    <Link href={lesson} className="ml-back">
      <ArrowLeft size={16} aria-hidden="true" /> {videoId ? "Back to the lesson" : "Micro-Learning"}
    </Link>
  );

  if (loading) {
    return (
      <div className="ml-page">
        <div className={flow.column}>
          {back}
          <p className="ml-note" role="status">Getting your questions…</p>
        </div>
      </div>
    );
  }

  if (problem) {
    return (
      <div className="ml-page">
        <div className={flow.column}>
          {back}
          <div className="ml-note" role="alert">
            <p>{problem}</p>
            {videoId && (
              <button
                type="button"
                className="ml-button"
                onClick={() => {
                  setProblem("");
                  setLoading(true);
                  setAttempt((n) => n + 1);
                }}
              >
                Try again
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (results) {
    const right = results.list.filter((result) => result.isCorrect).length;
    return (
      <div className="ml-page">
        <div className={flow.column}>
          {back}
          <h1 className={flow.title}>{right} of {results.list.length} right</h1>
          <QuestionLine states={results.list.map((result, i) => (skipped.has(i) ? "skipped" : result.isCorrect ? "right" : "wrong"))} />
          <p className={flow.lead}>{results.xp > 0 ? `You earned ${results.xp} XP.` : "You've already earned the XP for this video."}</p>
          <SessionRewards className="mt-4 !border-0 !bg-transparent !p-0" />

          <ol className={styles.review} aria-label="Your answers">
            {questions.map((q, i) => {
              const { isCorrect, answer, explanation } = results.list[i] ?? {};
              return (
                <li key={i}>
                  <h2>{i + 1}. {q.question}</h2>
                  {skipped.has(i) ? (
                    <p>Skipped. The right answer: <strong>{answer}</strong></p>
                  ) : isCorrect ? (
                    <p>Right: <strong>{answer}</strong></p>
                  ) : (
                    <>
                      <p>Wrong. Your answer: <strong>{answers[i]}</strong></p>
                      <p>The right answer: <strong>{answer}</strong></p>
                    </>
                  )}
                  {explanation && <p>{explanation}</p>}
                </li>
              );
            })}
          </ol>

          <div className={flow.next}>
            <button type="button" className="ml-button" onClick={speak}>Say it in your own words</button>
            <p className={flow.quiet}>Next, explain the lesson aloud or in writing and get feedback.</p>
          </div>
        </div>
      </div>
    );
  }

  const question = questions[currentIndex];
  const last = currentIndex === questions.length - 1;
  const answered = Object.hasOwn(answers, currentIndex);
  const unanswered = questions.filter((_, i) => !Object.hasOwn(answers, i)).length;

  return (
    <div className="ml-page">
      <div className={flow.column}>
        {back}
        <QuestionLine
          states={questions.map((_, i) => (Object.hasOwn(answers, i) ? "answered" : skipped.has(i) ? "skipped" : "new"))}
          current={currentIndex}
          reached={maxReached}
          onChoose={(i) => goTo(i)}
        />
        <p className={flow.quiet}>Question {currentIndex + 1} of {questions.length}</p>
        <h1 ref={heading} tabIndex={-1} className={styles.question}>{question.question}</h1>
        <Question
          key={currentIndex}
          name={`question-${currentIndex}`}
          label={question.question}
          options={question.options.map((option) => [option, option])}
          value={answers[currentIndex]}
          onChoose={choose}
        />
        {last && unanswered > 0 && (
          <p className={flow.quiet} role="status">
            {unanswered} question{unanswered === 1 ? " has" : "s have"} no answer. You can finish anyway.
          </p>
        )}
        <div className={flow.row}>
          {currentIndex > 0 ? (
            <button type="button" className={flow.ghost} onClick={() => goTo(currentIndex - 1)}>Previous</button>
          ) : (
            <span />
          )}
          {last ? (
            <button type="button" className="ml-button" onClick={finish} disabled={sending}>
              {sending ? "Checking your answers…" : "Finish quiz"}
            </button>
          ) : (
            <button type="button" className={answered ? "ml-button" : flow.ghost} onClick={goOn}>{answered ? "Next" : "Skip"}</button>
          )}
        </div>
      </div>
    </div>
  );
}

export default function QuizPage() {
  return (
    <Suspense fallback={<p className="ml-page ml-note" role="status">Getting your questions…</p>}>
      <Quiz />
    </Suspense>
  );
}

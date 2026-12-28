"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Mic, Square } from "lucide-react";
import VoiceLines from "@/app/components/micro-learning/VoiceLines";
import { setVoice } from "@/app/components/micro-learning/voice";
import { authFetch, isAuthenticated } from "@/lib/auth-client";
import { listenLoudness } from "@/lib/loudness";
import {
  MAX_AUDIO_BYTES,
  MAX_RECORDING_SECONDS,
  MAX_TEXT,
  afterRecording,
  afterRetry,
  audioFileFor,
  clock,
  join,
  transcriptionError,
} from "@/lib/recording";
import { CATEGORIES, categoryOfPlaylist } from "@/lib/skill-catalog";
import flow from "../flow.module.css";
import styles from "./round.module.css";

// Set by the quiz page
const quizSession = () => ({
  sessionId: localStorage.getItem('ml_sessionId'),
  videoId: localStorage.getItem('ml_videoId'),
});

// Outside the component: the clock is never read while drawing
const startClock = () => {
  const started = Date.now();
  return () => Math.floor((Date.now() - started) / 1000);
};

// The explanation is kept for this tab, so that a refresh doesn't lose it
const draftKey = () => {
  const { sessionId, videoId } = quizSession();
  return `ml_explanation:${sessionId}:${videoId}`;
};
const saveDraft = (value) => {
  try {
    sessionStorage.setItem(draftKey(), value);
  } catch { /* the draft is then lost on a refresh only */ }
};

export default function ArticulationRound() {
  const router = useRouter();
  const [lesson, setLesson] = useState(null); // { videoId, playlistId, title }, read from this browser
  const sound = useRef(null); // what the voice lines listen to

  const [text, setText] = useState('');
  const [liveText, setLiveText] = useState(''); // what the browser hears during this recording
  const [phase, setPhase] = useState('idle'); // 'idle', 'recording' or 'transcribing'
  const [seconds, setSeconds] = useState(0);
  const [problem, setProblem] = useState(null); // { message, canRetry } about a recording
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [error, setError] = useState(null);

  const textRef = useRef('');
  const recordingRef = useRef(null); // the newest recording
  const keptRef = useRef(null); // a recording that could not be transcribed, to send again
  const startingRef = useRef(false);
  const leftPageRef = useRef(false);

  const isRecording = phase === 'recording';
  const isTranscribing = phase === 'transcribing';

  const changeText = (value) => {
    textRef.current = value;
    setText(value);
    saveDraft(value);
  };

  useEffect(() => {
    const playlistId = localStorage.getItem('ml_playlistId') || '';
    setLesson({ videoId: quizSession().videoId, playlistId, title: localStorage.getItem('ml_videoTitle') });
    setVoice((categoryOfPlaylist(playlistId) ?? CATEGORIES[0]).voice);
    try {
      textRef.current = sessionStorage.getItem(draftKey()) ?? '';
    } catch { /* storage is off */ }
    setText(textRef.current);
  }, []);

  // Mark the active session as being in the "articulation" stage
  useEffect(() => {
    const markArticulationStage = async () => {
      try {
        const { sessionId, videoId } = quizSession();
        const videoTitle = localStorage.getItem('ml_videoTitle') || 'Micro-Learning Quiz';
        if (!isAuthenticated() || !videoId) return;
        await authFetch('/api/micro-learning/active-session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sessionId,
            gameType: 'voice',
            title: videoTitle,
            quizState: {
              stage: 'articulation',
              videoId,
              playlistId: localStorage.getItem('ml_playlistId') || undefined,
              videoTitle
            }
          })
        });
      } catch { /* silent */ }
    };
    markArticulationStage();
  }, []);

  // Release the microphone when the user leaves the page
  useEffect(() => {
    leftPageRef.current = false;
    return () => {
      leftPageRef.current = true;
      const recording = recordingRef.current;
      if (!recording) return;
      clearInterval(recording.timer);
      recording.recognition?.abort();
      recording.recorder.onstop = null; // the unfinished recording is dropped, not transcribed
      if (recording.recorder.state !== 'inactive') recording.recorder.stop();
      recording.recorder.stream.getTracks().forEach((track) => track.stop());
      recording.loudness?.close();
      sound.current = null;
    };
  }, []);

  // A live draft while recording. The final text comes from the server.
  const listen = (recording) => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) return;
    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.onresult = (event) => {
      if (recordingRef.current !== recording || recording.done) return;
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; ++i) {
        const said = event.results[i][0].transcript;
        if (event.results[i].isFinal) recording.heard = join(recording.heard, said);
        else interim += said;
      }
      recording.draft = join(recording.heard, interim);
      setLiveText(recording.draft);
      saveDraft(join(textRef.current, recording.draft));
    };
    recording.recognition = recognition;
    try {
      recognition.start();
    } catch { /* no live draft; the recording still works */ }
  };

  const startRecording = async () => {
    if (startingRef.current) return; // a second click while the browser asks for the microphone
    startingRef.current = true;
    setError(null);
    setProblem(null);
    keptRef.current = null;
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (leftPageRef.current) {
        // The user left while the browser was asking for permission
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const recorder = new MediaRecorder(stream, { audioBitsPerSecond: 32000 });
      const recording = { recorder, chunks: [], heard: '', draft: '' };
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) recording.chunks.push(event.data);
      };
      recorder.onstop = () => finishRecording(recording);
      recorder.start(1000);
      recordingRef.current = recording;
      recording.loudness = listenLoudness(stream);
      sound.current = { level: () => recording.loudness?.level() ?? null };

      const secondsSoFar = startClock();
      recording.timer = setInterval(() => {
        const elapsed = secondsSoFar();
        setSeconds(Math.min(elapsed, MAX_RECORDING_SECONDS));
        if (elapsed >= MAX_RECORDING_SECONDS) {
          setProblem({ message: 'Recording stopped after 10 minutes.' });
          stopRecording();
        }
      }, 500);

      setSeconds(0);
      setLiveText('');
      setPhase('recording');
      listen(recording);
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      setError(stream ? "Recording doesn't work in this browser." : 'Microphone access denied. Please enable permissions.');
    } finally {
      startingRef.current = false;
    }
  };

  const stopRecording = () => {
    const recorder = recordingRef.current?.recorder;
    if (!recorder || recorder.state === 'inactive') return;
    setPhase('transcribing');
    recorder.stop();
  };

  const finishRecording = async (recording) => {
    clearInterval(recording.timer);
    recording.recognition?.stop();
    recording.recorder.stream.getTracks().forEach((track) => track.stop());
    recording.loudness?.close();
    sound.current = null;
    setPhase('transcribing');

    const { type, name } = audioFileFor(recording.recorder.mimeType);
    const audio = new File(recording.chunks, name, { type });
    const before = textRef.current;
    const { transcript, failure } = audio.size > MAX_AUDIO_BYTES
      ? { failure: { message: 'This recording is too long.' } }
      : await transcribe(audio);

    // The draft is read only now: the browser's last words can arrive after the recording ends
    recording.done = true;
    changeText(afterRecording(before, transcript, recording.draft));
    setLiveText('');
    if (failure) {
      if (failure.canRetry) keptRef.current = { audio, before, shown: textRef.current };
      setProblem(failure);
    } else if (!transcript.trim()) {
      setProblem({ message: "We couldn't hear any speech." });
    }
    setPhase('idle');
  };

  // Gives { transcript }, or { transcript: null, failure } that says what to show
  const transcribe = async (audio) => {
    let status;
    let message;
    try {
      const body = new FormData();
      body.append('file', audio);
      const res = await authFetch('/api/micro-learning/whisper', { method: 'POST', body });
      status = res.status;
      const data = await res.json().catch(() => null);
      if (res.ok && typeof data?.text === 'string') return { transcript: data.text };
      message = data?.message;
    } catch { /* no connection */ }
    return { transcript: null, failure: { message: transcriptionError(status, message), canRetry: true } };
  };

  const retryTranscription = async () => {
    const kept = keptRef.current;
    if (!kept || phase !== 'idle') return;
    setProblem(null);
    setPhase('transcribing');
    const { transcript, failure } = await transcribe(kept.audio);
    if (failure) {
      setProblem(failure);
    } else {
      keptRef.current = null;
      changeText(afterRetry(textRef.current, kept, transcript));
      if (!transcript.trim()) setProblem({ message: "We couldn't hear any speech." });
    }
    setPhase('idle');
  };

  const handleFinalSubmit = async () => {
    if (!isSubmitEnabled) return;
    setIsAnalyzing(true);
    setError(null);
    try {
      const res = await authFetch('/api/micro-learning/analyze-explanation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...quizSession(),
          userExplanation: text
        }),
      });

      const data = await res.json();

      if (data.success) {
        try {
          sessionStorage.removeItem(draftKey());
        } catch { /* storage is off */ }
        // For the results page. sessionStorage survives a refresh but ends with this tab.
        sessionStorage.setItem('articulationResult', JSON.stringify({
          analysis: data.analysis,
          userText: text,
          xpEarned: data.xpEarned,
          videoId: quizSession().videoId,
          playlistId: localStorage.getItem('ml_playlistId') || ''
        }));

        // ─── CLEAR ACTIVE SESSION ON COMPLETION ───
        try {
          if (isAuthenticated()) {
            await authFetch('/api/micro-learning/active-session', {
              method: 'DELETE',
            });
          }
        } catch (err) {
          console.error('Failed to clear active session:', err);
        }

        // Redirect to results page
        router.push('/micro-learning/articulation-results');
      } else {
        throw Object.assign(new Error(data.message || data.error || "We couldn't check your explanation."), { fromServer: true });
      }
    } catch (err) {
      console.error("Final Analysis Error:", err);
      setError(err.fromServer ? err.message : "We couldn't check your explanation. Check your connection and try again.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  if (!lesson) return null;

  const displayText = join(text, liveText);
  const length = displayText.trim().length;
  const tooLong = length > MAX_TEXT;
  const isSubmitEnabled = length >= 20 && !tooLong && !isAnalyzing && phase === 'idle';
  const back = lesson.videoId
    ? `/micro-learning/video/${lesson.videoId}${lesson.playlistId ? `?list=${encodeURIComponent(lesson.playlistId)}` : ''}`
    : '/micro-learning';

  if (!lesson.videoId) {
    return (
      <div className="ml-page">
        <div className={flow.column}>
          <Link href={back} className="ml-back">
            <ArrowLeft size={16} aria-hidden="true" /> Micro-Learning
          </Link>
          <p className="ml-note">Finish a lesson&apos;s quiz first. Then you can explain it here.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="ml-page">
      <div className={flow.column}>
        <Link href={back} className="ml-back">
          <ArrowLeft size={16} aria-hidden="true" /> Back to the lesson
        </Link>
        <h1 className={flow.title}>Say it in your own words</h1>
        {lesson.title && <p className={flow.lead}>{lesson.title}</p>}
        <p className={flow.quiet}>Imagine explaining it to a friend.</p>

        {/* They rise and fall with your voice while you record */}
        <div className={styles.lines}>
          <VoiceLines live={sound} even />
        </div>

        <div className={styles.record}>
          <button
            type="button"
            className={styles.button}
            data-recording={isRecording || undefined}
            onClick={isRecording ? stopRecording : startRecording}
            disabled={isTranscribing || isAnalyzing}
          >
            <span aria-hidden="true">{isRecording ? <Square size={20} fill="currentColor" /> : <Mic size={24} />}</span>
            <span className={styles.word}>{isRecording ? 'Stop' : 'Record'}</span>
          </button>
          <p className={styles.time}>{clock(seconds)}</p>
          <p className={flow.quiet} role="status">
            {isRecording ? 'Recording' : isTranscribing ? 'Writing out what you said…' : 'Up to 10 minutes'}
          </p>
        </div>

        {error && (
          <div className={flow.alert} role="alert">
            <p>{error}</p>
            <button type="button" className={flow.link} onClick={() => setError(null)}>Close</button>
          </div>
        )}
        {problem && (
          <div className={flow.alert} role="alert">
            <p>{problem.message}</p>
            {problem.canRetry && (
              <button type="button" className={flow.link} onClick={retryTranscription} disabled={phase !== 'idle'}>Try again</button>
            )}
          </div>
        )}

        <div className={styles.paper}>
          <label htmlFor="explanation">Your explanation, spoken above or typed here</label>
          <textarea
            id="explanation"
            rows={8}
            value={displayText}
            onChange={(e) => changeText(e.target.value)}
            disabled={isAnalyzing}
            readOnly={phase !== 'idle'}
            placeholder="Your words appear here as you speak…"
          />
          <p className={styles.count}>
            {length < 20
              ? `At least 20 characters. ${length} so far.`
              : `${length.toLocaleString('en-US')}${length >= MAX_TEXT * 0.9 ? ' of 10,000' : ''} characters`}
          </p>
        </div>
        {tooLong && (
          <p className={flow.alert} role="alert">Shorten your explanation to 10,000 characters before you send it.</p>
        )}

        <div className={flow.next}>
          <button type="button" className="ml-button" onClick={handleFinalSubmit} disabled={!isSubmitEnabled}>
            {isAnalyzing ? 'Checking your explanation…' : error ? 'Try again' : 'Get feedback'}
          </button>
        </div>
      </div>
    </div>
  );
}

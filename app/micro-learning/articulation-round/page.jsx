'use client'

import { authFetch, isAuthenticated } from "@/lib/auth-client";
import React, { useState, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import BackButton from '@/app/components/micro-learning/BackButton';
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
} from '@/lib/recording';
import { 
  AlertTriangle, 
  X, 
  Mic, 
  Square, 
  Sparkles, 
  Loader2 
} from 'lucide-react';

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
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  const [text, setText] = useState('');
  const [liveText, setLiveText] = useState(''); // what the browser hears during this recording
  const [phase, setPhase] = useState('idle'); // 'idle', 'recording' or 'transcribing'
  const [seconds, setSeconds] = useState(0);
  const [problem, setProblem] = useState(null); // { message, canRetry } about a recording
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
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
    setMounted(true);
    try {
      textRef.current = sessionStorage.getItem(draftKey()) ?? '';
    } catch { /* storage is off */ }
    setText(textRef.current);
  }, []);

  const isLight = resolvedTheme === 'light';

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
          xpEarned: data.xpEarned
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
        throw Object.assign(new Error(data.error || "Cognitive Audit failed."), { fromServer: true });
      }
    } catch (err) {
      console.error("Final Analysis Error:", err);
      setError(err.fromServer ? err.message : "Neural Audit Timeout: Check your connection and retry.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  if (!mounted) return null;

  const displayText = join(text, liveText);
  const charCount = displayText.length;
  const length = displayText.trim().length;
  const tooLong = length > MAX_TEXT;
  const isSubmitEnabled = length >= 20 && !tooLong && !isAnalyzing && phase === 'idle';
  const problemColor = isLight ? '#be123c' : '#fda4af';

  // Status text & LED state
  let statusText = 'READY FOR INPUT';
  let ledColor = isLight ? '#059669' : '#10b981';
  let ledClass = 'pulse-green';
  if (isRecording) {
    statusText = `LIVE RECORDING... ${clock(seconds)}`;
    ledColor = '#f43f5e';
    ledClass = 'pulse-red';
  } else if (isTranscribing) {
    statusText = 'FINALIZING TEXT...';
    ledColor = isLight ? '#7C3AED' : '#934CF0';
    ledClass = '';
  }

  return (
    <div
      className="ml-articulation-root"
      style={{
        backgroundColor: 'transparent',
        color: isLight ? '#242038' : '#fff',
        width: '100%',
        maxWidth: '100%',
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'stretch',
        justifyContent: 'center',
        position: 'relative',
        overflow: 'hidden',
        margin: 0,
        padding: '16px',
      }}
    >
      <BackButton target="back" />
      {/* Main content */}
      <div
        style={{
          position: 'relative',
          zIndex: 10,
          width: '100%',
          maxWidth: '900px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '16px 16px 32px 16px',
          flex: 1,
          minHeight: 0,
          animation: 'fadeSlideIn 1s ease-out forwards',
        }}
      >
        {/* Header */}
        <div style={{ textAlign: 'center', marginBottom: '24px' }}>
          <h1 style={{
            fontSize: 'clamp(2rem, 4vw, 3.2rem)',
            fontWeight: '800',
            letterSpacing: '-0.02em',
            marginBottom: '10px',
            lineHeight: 1.1,
          }}>
            Neural <span style={{ color: isLight ? '#643e99' : '#bb9af7' }}>Articulation</span>
          </h1>
          <p style={{
            color: isLight ? '#64748b' : '#94A3B8',
            fontSize: '1.15rem',
            fontWeight: '500',
          }}>
            Explain the concept in your own words.
          </p>
        </div>

        {/* Error Banner */}
        {error && (
          <div style={{
            width: '100%',
            marginBottom: '24px',
            background: isLight ? 'rgba(244, 63, 94, 0.05)' : 'rgba(244, 63, 94, 0.1)',
            border: '1px solid rgba(244, 63, 94, 0.3)',
            WebkitBackdropFilter: 'blur(10px)',
            borderRadius: '16px',
            padding: '16px 24px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            color: '#f43f5e',
            animation: 'shakeIn 0.4s ease',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <AlertTriangle size={18} />
              <span style={{ fontWeight: '600', fontSize: '0.875rem' }}>{error}</span>
            </div>
            <button
              aria-label="Dismiss"
              onClick={() => setError(null)}
              style={{
                background: 'transparent',
                border: 'none',
                color: '#f43f5e',
                cursor: 'pointer',
                fontSize: '1.2rem',
                opacity: 0.7,
                transition: 'opacity 0.2s',
              }}
              onMouseEnter={e => e.currentTarget.style.opacity = '1'}
              onMouseLeave={e => e.currentTarget.style.opacity = '0.7'}
            >
              <X size={18} />
            </button>
          </div>
        )}

        {problem && (
          <div role="alert" style={{
            width: '100%',
            marginBottom: '24px',
            border: '1px solid rgba(244, 63, 94, 0.3)',
            background: isLight ? 'rgba(244, 63, 94, 0.05)' : 'rgba(244, 63, 94, 0.1)',
            borderRadius: '16px',
            padding: '16px 24px',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            color: problemColor,
            fontWeight: '600',
            fontSize: '0.875rem',
          }}>
            <span>{problem.message}</span>
            {problem.canRetry && (
              <button
                type="button"
                onClick={retryTranscription}
                disabled={phase !== 'idle'}
                style={{ padding: '6px 16px', borderRadius: '999px', border: `1px solid ${problemColor}`, color: problemColor, fontWeight: '700', cursor: 'pointer' }}
              >
                Try again
              </button>
            )}
          </div>
        )}

        {/* Main Card */}
        <div 
          className="glass-card"
          style={{
            width: '100%',
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            background: isLight ? 'rgba(255, 255, 255, 0.6)' : 'rgba(147, 76, 240, 0.05)',
            WebkitBackdropFilter: 'blur(20px)',
            border: `1px solid ${isLight ? 'rgba(144, 103, 198, 0.15)' : 'rgba(255, 255, 255, 0.1)'}`,
            borderRadius: '40px',
            padding: 'clamp(20px, 3vw, 40px)',
            boxShadow: isLight ? '0 25px 50px -12px rgba(144, 103, 198, 0.1)' : '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
            minHeight: 0,
          }}
        >
          {/* Status Bar + Mic Button */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: '32px',
          }}>
            {/* Status Pill */}
            <div style={{
              background: isLight ? 'rgba(144, 103, 198, 0.05)' : 'rgba(255, 255, 255, 0.03)',
              border: `1px solid ${isLight ? 'rgba(144, 103, 198, 0.1)' : 'rgba(255, 255, 255, 0.05)'}`,
              borderRadius: '999px',
              padding: '10px 20px',
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
            }}>
              <div
                className={ledClass}
                style={{
                  width: '12px',
                  height: '12px',
                  borderRadius: '50%',
                  backgroundColor: ledColor,
                  transition: 'background-color 0.3s',
                }}
              />
              <span style={{
                color: isLight ? '#64748b' : '#94A3B8',
                fontSize: '10px',
                fontWeight: '700',
                letterSpacing: '0.2em',
                textTransform: 'uppercase',
              }}>
                {statusText}
              </span>
            </div>

            {/* Mic Button */}
            <button
              type="button"
              onClick={isRecording ? stopRecording : startRecording}
              disabled={isTranscribing || isAnalyzing}
              style={{
                opacity: isTranscribing || isAnalyzing ? 0.5 : 1,
                background: isRecording
                  ? '#f43f5e'
                  : `linear-gradient(135deg, ${isLight ? '#8257b8' : '#8a45e6'}, ${isLight ? '#4338CA' : '#4338CA'})`,
                color: '#fff',
                border: 'none',
                padding: '14px 32px',
                borderRadius: '999px',
                cursor: 'pointer',
                fontWeight: '700',
                fontSize: '0.875rem',
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                boxShadow: isLight ? '0 4px 12px rgba(144, 103, 198, 0.2)' : 'none',
              }}
            >
              <span>{isRecording ? <Square size={18} fill="#fff" /> : <Mic size={18} />}</span>
              <span>{isRecording ? 'Stop Recording' : 'Start Recording'}</span>
            </button>
          </div>

          {/* Textarea */}
          <div style={{ position: 'relative', marginBottom: '24px', flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
            <textarea
              value={displayText}
              onChange={(e) => changeText(e.target.value)}
              disabled={isAnalyzing}
              readOnly={phase !== 'idle'}
              placeholder="Your explanation will appear here as you speak..." aria-label="Your explanation"
              className="articulation-textarea"
              style={{
                width: '100%',
                height: '100%',
                minHeight: '150px',
                background: isLight ? 'rgba(255, 255, 255, 0.8)' : '#050505',
                border: `1px solid ${isRecording ? 'rgba(244, 63, 94, 0.5)' : error ? 'rgba(244, 63, 94, 0.3)' : (isLight ? 'rgba(144, 103, 198, 0.2)' : 'rgba(147, 76, 240, 0.2)')}`,
                borderRadius: '24px',
                padding: '32px',
                color: isLight ? '#242038' : '#fff',
                fontSize: '1.15rem',
                lineHeight: '1.7',
                outline: 'none',
                resize: 'none',
                fontFamily: 'inherit',
                transition: 'all 0.3s ease',
                boxShadow: isRecording
                   ? '0 0 25px rgba(244, 63, 94, 0.2)'
                   : 'none',
              }}
              onFocus={e => {
                if (!isRecording) {
                  e.currentTarget.style.borderColor = isLight ? '#9067C6' : '#934CF0';
                  e.currentTarget.style.boxShadow = isLight ? '0 0 20px rgba(144, 103, 198, 0.1)' : '0 0 20px rgba(147, 76, 240, 0.15)';
                }
              }}
              onBlur={e => {
                if (!isRecording) {
                  e.currentTarget.style.borderColor = isLight ? 'rgba(144, 103, 198, 0.2)' : 'rgba(147, 76, 240, 0.2)';
                  e.currentTarget.style.boxShadow = 'none';
                }
              }}
            />
            {/* Character count */}
            <div style={{
              position: 'absolute',
              bottom: '24px',
              right: '32px',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              fontSize: '12px',
              color: isLight ? '#64748b' : '#52525b',
              fontWeight: '500',
            }}>
              <span style={{ color: tooLong ? problemColor : charCount >= 20 ? (isLight ? '#643e99' : '#bb9af7') : (isLight ? '#475569' : '#a1a1aa') }}>{charCount.toLocaleString('en-US')}</span>
              <span>{charCount >= MAX_TEXT * 0.9 ? '/ 10,000 characters' : '/ 20 min characters'}</span>
            </div>
          </div>
          {tooLong && (
            <p role="alert" style={{ color: problemColor, fontWeight: '600', fontSize: '0.875rem', margin: '0 0 16px' }}>
              Shorten your explanation to 10,000 characters before you submit.
            </p>
          )}

          {/* Submit Button */}
          <button
            onClick={handleFinalSubmit}
            disabled={!isSubmitEnabled}
            style={{
              width: '100%',
              padding: '24px',
              borderRadius: '16px',
              background: isSubmitEnabled
                ? (error ? '#f43f5e' : `linear-gradient(135deg, ${isLight ? '#8257b8' : '#8a45e6'}, ${isLight ? '#4338CA' : '#4338CA'})`)
                : `linear-gradient(135deg, ${isLight ? '#8257b8' : '#8a45e6'}, ${isLight ? '#4338CA' : '#4338CA'})`,
              color: '#fff',
              fontWeight: '800',
              border: 'none',
              cursor: isSubmitEnabled ? 'pointer' : 'not-allowed',
              fontSize: '1.15rem',
              opacity: isSubmitEnabled ? 1 : 0.3,
              transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '12px',
              boxShadow: isSubmitEnabled && isLight ? '0 10px 20px rgba(144, 103, 198, 0.2)' : 'none',
            }}
            onMouseEnter={e => {
              if (isSubmitEnabled) {
                e.currentTarget.style.transform = 'scale(1.02)';
                e.currentTarget.style.boxShadow = isLight ? '0 10px 40px rgba(144, 103, 198, 0.3)' : '0 0 30px rgba(147, 76, 240, 0.4)';
              }
            }}
            onMouseLeave={e => {
              e.currentTarget.style.transform = 'scale(1)';
              e.currentTarget.style.boxShadow = isSubmitEnabled && isLight ? '0 10px 20px rgba(144, 103, 198, 0.2)' : 'none';
            }}
            onMouseDown={e => {
              if (isSubmitEnabled) e.currentTarget.style.transform = 'scale(0.98)';
            }}
            onMouseUp={e => {
              if (isSubmitEnabled) e.currentTarget.style.transform = 'scale(1.02)';
            }}
          >
            <span>
              {isAnalyzing ? <Loader2 size={18} className="animate-spin" /> : isSaving ? <Loader2 size={18} className="animate-spin" /> : error ? 'Retry Audit' : 'Analyze My Explanation'}
            </span>
            {!isAnalyzing && !isSaving && <Sparkles size={18} />}
          </button>
        </div>
      </div>

      <style>{`
        @keyframes fadeSlideIn {
          from { opacity: 0; transform: translateY(40px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes shakeIn {
          0%, 100% { transform: translateX(0); }
          25% { transform: translateX(-5px); }
          75% { transform: translateX(5px); }
        }
        @keyframes pulse-red {
          0% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(244, 63, 94, 0.7); }
          70% { transform: scale(1); box-shadow: 0 0 0 10px rgba(244, 63, 94, 0); }
          100% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(244, 63, 94, 0); }
        }
        @keyframes pulse-green {
          0% { transform: scale(0.95); box-shadow: 0 0 0 0 ${isLight ? 'rgba(5, 150, 105, 0.2)' : 'rgba(16, 185, 129, 0.4)'}; }
          70% { transform: scale(1); box-shadow: 0 0 0 6px rgba(16, 185, 129, 0); }
          100% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(16, 185, 129, 0); }
        }
        .pulse-red {
          animation: pulse-red 2s infinite;
        }
        .pulse-green {
          animation: pulse-green 2s infinite;
        }
        .animate-spin {
          animation: spin 1s linear infinite;
        }
        .articulation-textarea::-webkit-scrollbar {
          width: 6px;
        }
        .articulation-textarea::-webkit-scrollbar-track {
          background: transparent;
        }
        .articulation-textarea::-webkit-scrollbar-thumb {
          background: ${isLight ? 'rgba(144, 103, 198, 0.2)' : 'rgba(147, 76, 240, 0.3)'};
          border-radius: 10px;
        }
        .articulation-textarea::-webkit-scrollbar-thumb:hover {
          background: ${isLight ? 'rgba(144, 103, 198, 0.4)' : 'rgba(147, 76, 240, 0.5)'};
        }
        .articulation-textarea {
          scrollbar-width: thin;
          scrollbar-color: ${isLight ? 'rgba(144, 103, 198, 0.2)' : 'rgba(147, 76, 240, 0.3)'} transparent;
        }

        /* Layout responsiveness */
        .ml-articulation-root {
          flex-direction: column;
        }

        @media (min-width: 768px) {
          .ml-articulation-root {
            flex-direction: row;
          }
        }
      `}</style>
    </div>
  );
}

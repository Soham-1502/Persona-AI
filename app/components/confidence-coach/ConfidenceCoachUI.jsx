import { useState, useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Mic, Video, Square, Play, CheckCircle, Loader2, Eye, Activity, Zap, TrendingUp, Timer } from "lucide-react";
// Porcupine removed to use native SpeechRecognition commands
import { startMediaPipeStream } from "./MediaPipeAnalyzer";
import { AudioAnalyzer } from "./AudioAnalyzer";
import { authFetch } from "@/lib/auth-client";
import { dominantExpression, paceOf } from "@/lib/speech-metrics";
import { createTranscript } from "@/lib/speech-transcript";
import { toast } from "sonner";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CATEGORY_MAP } from "@/lib/data";
import SessionRewards from "@/app/components/pip/SessionRewards";
import Pip from "@/app/components/pip/Pip";
import { pipSay } from "@/lib/pip";
import { COACH_SCENARIOS } from "@/lib/personalize";

const METRIC_TO_CATEGORY = {
    eyeContact: 'posture',
    posture: 'posture',
    vocalStability: 'communication',
    pacing: 'communication',
    emotion: 'emotional-intelligence'
};

const METRIC_DISPLAY_NAMES = {
    eyeContact: 'Eye Contact',
    posture: 'Posture',
    vocalStability: 'Voice Stability',
    pacing: 'Speaking Pace'
};

// Why the camera could not be turned on, by the name of the browser's error
function cameraProblemText(name) {
    if (name === 'NotAllowedError' || name === 'SecurityError') {
        return 'Access was refused. Allow the camera and microphone for this site in your browser, then try again.';
    }
    if (name === 'NotFoundError' || name === 'OverconstrainedError') {
        return 'No camera or microphone was found. Connect one and try again.';
    }
    if (name === 'NotReadableError' || name === 'AbortError') {
        return 'The camera or microphone is in use by another app. Close it and try again.';
    }
    return 'The camera could not be turned on. Please try again.';
}

const SCENARIO_WEIGHTS = {
    "Job Interview": { eyeContact: 4.0, posture: 3.0, emotion: 1.5, vocal: 0.8, pacing: 0.7 },
    "Presentation": { eyeContact: 2.0, posture: 1.5, emotion: 1.5, vocal: 3.0, pacing: 2.0 },
    "Negotiation": { eyeContact: 3.0, posture: 1.0, emotion: 3.0, vocal: 2.0, pacing: 1.0 },
    "Crisis Management": { eyeContact: 2.0, posture: 1.0, emotion: 3.5, vocal: 2.5, pacing: 1.0 },
    "Networking": { eyeContact: 3.5, posture: 1.5, emotion: 2.0, vocal: 1.5, pacing: 1.5 },
    "Salary Discussion": { eyeContact: 3.0, posture: 2.0, emotion: 2.5, vocal: 1.5, pacing: 1.0 },
    "Hostile Q&A": { eyeContact: 3.0, posture: 1.5, emotion: 2.5, vocal: 2.0, pacing: 1.0 },
    "Impromptu Pitch": { eyeContact: 2.5, posture: 1.0, emotion: 1.5, vocal: 2.5, pacing: 2.5 }
};

export function ConfidenceCoachUI() {
    // Video state
    const videoRef = useRef(null);
    const [stream, setStream] = useState(null);
    const leftPageRef = useRef(false);
    const streamRef = useRef(null); // Ref to always hold the live stream — avoids stale closure on cleanup
    const askingRef = useRef(false);
    const [isAskingCamera, setIsAskingCamera] = useState(false); // the browser is asking for permission
    const [cameraProblem, setCameraProblem] = useState("");
    // The voice commands call these through refs, so they see the screen as it is now
    const startSessionRef = useRef(null);
    const endSessionRef = useRef(null);

    // Session state
    const [sessionStatus, setSessionStatus] = useState("idle"); // idle, analyzing, ended
    const [scenarioCategory, setScenarioCategory] = useState("Job Interview"); // default scenario category
    const [difficulty, setDifficulty] = useState("Beginner"); // Beginner, Intermediate, Expert
    const [question, setQuestion] = useState(""); // generated question string
    const [previousQuestions, setPreviousQuestions] = useState([]); // history of questions asked this session
    const [isGeneratingQuestion, setIsGeneratingQuestion] = useState(false);
    const [sessionId, setSessionId] = useState(null);
    const [startTime, setStartTime] = useState(null);

    // Transcript state
    const [userAnswer, setUserAnswer] = useState("");
    const [interimAnswer, setInterimAnswer] = useState("");
    const [recognitionLang, setRecognitionLang] = useState("en-IN"); // Changed to en-IN for better Indian accent detection
    const recognitionRef = useRef(null);
    const transcriptRef = useRef(null); // everything said so far, also across restarts of the recognition

    // ML Analyzers
    const audioAnalyzerRef = useRef(null);
    const mediaPipeCleanupRef = useRef(null);
    const [mlStats, setMlStats] = useState({
        faceFrames: 0,
        lookingFrames: 0,
        postures: [],
        postureTotal: 0,
        postureFrames: 0,
        positiveFrames: 0,
        tenseFrames: 0,
        emotionMeasuredFrames: 0,
        currentPostureRatio: 0,
        handFrames: 0,
        visibleHandFrames: 0
    });
    const [audioStats, setAudioStats] = useState(null);

    // Live Breakdown Metrics
    const [liveMetrics, setLiveMetrics] = useState({
        eyeContact: 0,
        posture: 0,
        pitch: 0,
        energy: 0,
        pace: 0,
        wpm: 0,
        isSpeaking: false
    });

    // Final Payload
    const [finalScore, setFinalScore] = useState(null);
    const [finalDataPayload, setFinalDataPayload] = useState(null);
    const [savedSessionId, setSavedSessionId] = useState(null); // set once a new session is stored
    const [aiFeedback, setAiFeedback] = useState([]);
    const [isGeneratingFeedback, setIsGeneratingFeedback] = useState(false);
    const [aiFeedbackError, setAiFeedbackError] = useState(false);
    const [recommendedTraining, setRecommendedTraining] = useState(null);
    const [isLoadingTraining, setIsLoadingTraining] = useState(false);
    const [idealAnswer, setIdealAnswer] = useState(null); // { idealAnswer, annotation }
    const [isGeneratingIdeal, setIsGeneratingIdeal] = useState(false);

    // Latest State Refs (to avoid hook dependency loops)
    const mlStatsRef = useRef(mlStats);
    const userAnswerRef = useRef(userAnswer);
    const interimAnswerRef = useRef(interimAnswer);

    const searchParams = useSearchParams();
    const urlSessionId = searchParams?.get('sessionId');

    useEffect(() => { mlStatsRef.current = mlStats; }, [mlStats]);
    useEffect(() => { userAnswerRef.current = userAnswer; }, [userAnswer]);
    useEffect(() => { interimAnswerRef.current = interimAnswer; }, [interimAnswer]);

    const scenarios = ["Job Interview", "Presentation", "Networking", "Negotiation", "Crisis Management", "Impromptu Pitch", "Hostile Q&A", "Salary Discussion"];

    useEffect(() => {
        authFetch("/api/preferences")
            .then((res) => (res.ok ? res.json() : null))
            .then((data) => {
                const scenario = COACH_SCENARIOS[data?.preferences.goal];
                if (scenario) setScenarioCategory(scenario);
            })
            .catch(() => {});
    }, []);

    // Fetch historical session if navigated via Review button
    useEffect(() => {
        if (!urlSessionId) return;

        const fetchHistoricalSession = async () => {
            setSessionStatus("analyzing");
            setIsLoadingTraining(true);
            try {
                const res = await authFetch(`/api/confidence-coach/session?sessionId=${urlSessionId}`);
                if (res.ok) {
                    const json = await res.json();
                    const s = json.session;
                    
                    setSessionId(s.sessionId);
                    setQuestion(s.question);
                    setUserAnswer(s.userAnswer);
                    setFinalScore(s.score);
                    
                    // Re-construct the metrics object exactly as expected by the results UI
                    const mappedMetrics = {
                        eyeContact: s.metrics?.eyeContact || 0,
                        posture: s.metrics?.posture || 0,
                        emotion: s.metrics?.emotion || "Neutral",
                        vocalStability: s.metrics?.vocalStability || 0,
                        pacing: s.metrics?.pacing || 0,
                        wpm: s.metrics?.wpm || 0,
                        fillers: s.metrics?.fillers || 0
                    };
                    
                    setFinalDataPayload({
                        finalCalculatedScore: s.score,
                        metrics: mappedMetrics,
                        timeTaken: s.timeTaken,
                        meta: {
                            wpm: s.metrics?.wpm || 0,
                            fillers: s.metrics?.fillers || 0,
                            wordCount: s.meta?.wordCount || 0,
                            pitchStability: s.metrics?.vocalStability || 0,
                            energyTrend: s.meta?.energyTrend || 'Stable'
                        }
                    });
                    
                    // Pre-fill fallback stats so UI components don't crash when measuring averages
                    setMlStats(prev => ({ ...prev, currentPostureRatio: (s.metrics?.posture || 0) / 100 }));
                    setAudioStats({ pitchStability: s.metrics?.vocalStability || 0, energyTrend: s.meta?.energyTrend || 'Stable' });
                    
                    setSessionStatus("ended");

                    if (s.scenario) setScenarioCategory(s.scenario);
                    if (s.difficulty) setDifficulty(s.difficulty);
                    // Sessions from before the feedback was saved get it now, once
                    if (s.aiFeedback?.length) setAiFeedback(s.aiFeedback);
                    else fetchAiFeedback(mappedMetrics, s.userAnswer, s.question, s.scenario, s.difficulty, s.sessionId);
                    fetchRecommendedTraining(mappedMetrics);
                    if (s.idealAnswer?.idealAnswer) setIdealAnswer(s.idealAnswer);
                    else fetchIdealAnswer(s.question, s.userAnswer, s.scenario, s.difficulty, s.sessionId);
                    
                    setIsLoadingTraining(false);
                } else {
                    console.error("Failed to load past session");
                    setSessionStatus("idle");
                    setIsLoadingTraining(false);
                }
            } catch (err) {
                console.error("Error loading session:", err);
                setSessionStatus("idle");
                setIsLoadingTraining(false);
            }
        };

        fetchHistoricalSession();
    }, [urlSessionId]);

    // Like getUserMedia, but turns the camera off again if the user left while the browser was asking,
    // or if another camera stream is already in use
    const openCamera = async (constraints) => {
        const media = await navigator.mediaDevices.getUserMedia(constraints);
        if (leftPageRef.current || streamRef.current) {
            media.getTracks().forEach(track => track.stop());
            throw new DOMException("The camera is not needed any more", "AbortError");
        }
        return media;
    };

    // Only a click on "Turn on camera" asks for the camera and microphone
    const turnOnCamera = async () => {
        if (streamRef.current || askingRef.current) return;
        askingRef.current = true;
        setIsAskingCamera(true);
        setCameraProblem("");
        try {
            // First get basic stream to trigger permission prompt so labels become visible
            const tempStream = await openCamera({ video: true, audio: true });

            const devices = await navigator.mediaDevices.enumerateDevices();
            const videoInputs = devices.filter(d => d.kind === 'videoinput');

            // Stop the temporary stream to free up the hardware
            tempStream.getTracks().forEach(track => track.stop());

            // Find the requested built-in camera or fall back
            const targetCamera = videoInputs.find(d =>
                d.label.toLowerCase().includes('usb2.0') ||
                d.label.toLowerCase().includes('uvc webcam')
            );

            const videoConstraints = targetCamera ? {
                deviceId: { exact: targetCamera.deviceId },
                width: { ideal: 1280 },
                height: { ideal: 720 }
            } : {
                width: { ideal: 1280 },
                height: { ideal: 720 }
            };

            const mediaStream = await openCamera({
                video: videoConstraints,
                audio: true
            });

            streamRef.current = mediaStream;
            setStream(mediaStream);

            if (videoRef.current) {
                videoRef.current.srcObject = mediaStream;
            }
        } catch (err) {
            if (leftPageRef.current || streamRef.current) return;
            console.error("Failed to access camera/mic:", err);
            try {
                const basicStream = await openCamera({ video: true, audio: true });
                streamRef.current = basicStream;
                setStream(basicStream);
            } catch {
                if (!leftPageRef.current) setCameraProblem(cameraProblemText(err.name));
            }
        } finally {
            askingRef.current = false;
            setIsAskingCamera(false);
        }
    };

    // Stops every track; the speech recognition stops with the stream
    const turnOffCamera = () => {
        immediateCleanup();
        setStream(null);
    };

    // Stop camera/analyzers immediately — shared between navigation intercept and unmount
    const immediateCleanup = () => {
        if (streamRef.current) {
            streamRef.current.getTracks().forEach(track => track.stop());
            streamRef.current = null;
            // Later, because Next.js changes the history at a moment when state can't be set
            queueMicrotask(() => { if (!streamRef.current) setStream(null); });
        }
        if (videoRef.current) {
            videoRef.current.srcObject = null;
        }
        if (mediaPipeCleanupRef.current) {
            mediaPipeCleanupRef.current();
            mediaPipeCleanupRef.current = null;
        }
        if (audioAnalyzerRef.current) {
            audioAnalyzerRef.current.stop();
            audioAnalyzerRef.current = null;
        }
    };

    // Intercept history.pushState / replaceState so camera stops the INSTANT
    // the user clicks a sidebar link — before React unmounts the component.
    useEffect(() => {
        leftPageRef.current = false;
        const { pushState, replaceState } = history;
        const stopFirst = (original) => function (...args) {
            immediateCleanup();
            return original.apply(this, args);
        };
        const ownPush = stopFirst(pushState);
        const ownReplace = stopFirst(replaceState);
        history.pushState = ownPush;
        history.replaceState = ownReplace;

        return () => {
            leftPageRef.current = true;
            immediateCleanup();
            if (history.pushState === ownPush) history.pushState = pushState;
            if (history.replaceState === ownReplace) history.replaceState = replaceState;
        };
    }, []);

    // Sync stream with video element
    useEffect(() => {
        if (stream && videoRef.current) {
            videoRef.current.srcObject = stream;
            
            // A camera or microphone that stops by itself (unplugged, or taken away) turns both off
            const handleEnd = () => {
                stream.getTracks().forEach(track => track.stop());
                streamRef.current = null;
                setStream(null);
                setCameraProblem("The camera or microphone stopped.");
            };
            const tracks = stream.getTracks();
            tracks.forEach(track => track.addEventListener('ended', handleEnd));
            return () => tracks.forEach(track => track.removeEventListener('ended', handleEnd));
        }
    }, [stream]);

    // Derived state for actual video track active status
    const isCameraEnabled = stream && stream.getVideoTracks().some(track => track.readyState === 'live' && track.enabled);

    // Live Metrics Update Loop
    useEffect(() => {
        let interval;
        if (sessionStatus === "analyzing" && startTime) {
            interval = setInterval(() => {
                const now = Date.now();
                const durationMinutes = (now - startTime) / 60000;

                // Calculate WPM from ref
                const words = userAnswerRef.current.trim().split(/\s+/).filter(w => w.length > 0).length;
                const wpm = durationMinutes > 0 ? Math.round(words / durationMinutes) : 0;

                // Sync with audio analyzer
                let pitch = 0;
                let energy = 0;
                if (audioAnalyzerRef.current) {
                    const metrics = audioAnalyzerRef.current.getMetrics();
                    pitch = Math.min(100, (metrics.currentPitch / 300) * 100);
                    energy = metrics.currentEnergy;
                }

                const currentMl = mlStatsRef.current;

                // Real-time instantaneous metrics (last 10-30 frames ~ 1 second)
                const recentLooks = currentMl.recentLooks || [];
                const lookRatio = recentLooks.length > 0 ? (recentLooks.filter(Boolean).length / recentLooks.length) : 0;

                const recentPostures = currentMl.postures.slice(-20); // numeric scores, last 20 frames
                let livePosture = 0;
                if (recentPostures.length > 0) {
                    // -1 means no one detected = 0 points
                    const total = recentPostures.reduce((s, v) => s + Math.max(0, v), 0);
                    livePosture = Math.round(total / recentPostures.length);
                }

                setLiveMetrics(prev => ({
                    ...prev,
                    eyeContact: Math.round(lookRatio * 100),
                    posture: livePosture,
                    pitch: Math.round(pitch),
                    energy: Math.min(100, Math.round(energy * 1.5)), // Added sensitivity boost for live bar
                    wpm: wpm,
                    pace: Math.round(paceOf(wpm).score * 100),
                    isSpeaking: interimAnswerRef.current.length > 0 || (Date.now() - prev.lastSpeechTime < 2000),
                    lastSpeechTime: interimAnswerRef.current.length > 0 ? Date.now() : (prev.lastSpeechTime || 0)
                }));
            }, 500);
        }
        return () => {
            if (interval) {
                clearInterval(interval);
            }
        };
    }, [sessionStatus, startTime]); // Removed userAnswer, interimAnswer, mlStats dependencies

    // Voice Command Detection via SpeechRecognition
    // (Porcupine removed to avoid external API key dependency)

    const isStreamOn = Boolean(stream);

    useEffect(() => {
        // Listens while the camera and microphone are on, before and during a session
        if (sessionStatus === "ended" || !isStreamOn) {
            if (recognitionRef.current) {
                try { recognitionRef.current.abort(); } catch (e) { }
            }
            return;
        }

        let active = true;
        let running = false; // false until our own run starts, so words from before it are left out
        transcriptRef.current ??= createTranscript();
        const spoken = transcriptRef.current;
        const showTranscript = () => {
            setUserAnswer(spoken.text);
            userAnswerRef.current = spoken.text;
            setInterimAnswer(spoken.interim);
            interimAnswerRef.current = spoken.interim;
        };
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRecognition) {
            console.warn("Speech recognition not supported in this browser.");
            return;
        }

        let recognition = recognitionRef.current;
        if (!recognition) {
            recognition = new SpeechRecognition();
            recognition.continuous = true;
            recognition.interimResults = true;
            recognition.maxAlternatives = 3; // Allow more context for phonetic matching
            recognition.lang = recognitionLang;
            recognitionRef.current = recognition;
        } else {
            // Update language if it changed
            recognition.lang = recognitionLang;
        }

        recognition.onstart = () => { running = true; };

        recognition.onresult = (event) => {
            if (!active || !running) return;

            for (let i = 0; i < event.results.length; ++i) {
                const result = event.results[i];
                const rawText = result[0].transcript.toLowerCase().trim();

                // --- COMMAND SCANNER ---
                if (sessionStatus === "idle" && (rawText === "start" || rawText === "begin" || rawText.includes("begin session"))) {
                    startSessionRef.current();
                    return;
                }

                if (sessionStatus === "analyzing" && (rawText.includes("end this speech") || rawText === "finish" || rawText === "stop session")) {
                    endSessionRef.current();
                    return;
                }
            }

            if (sessionStatus === "analyzing") {
                spoken.update(event.results);
                showTranscript();
            }
        };

        recognition.onerror = (event) => {
            console.warn("Speech Recognition Error:", event.error);
            if (event.error === 'not-allowed') {
                console.error("🎤 Speech Recognition blocked by user/browser.");
            } else if (event.error === 'language-not-supported') {
                console.warn(`🎤 Language ${recognitionLang} not supported, falling back to en-US`);
                setRecognitionLang("en-US");
            }
        };

        recognition.onend = () => {
            // The next run starts with an empty result list, so keep what was said until now
            if (active && running && sessionStatus === "analyzing") {
                spoken.endRun();
                showTranscript();
            }
            running = false;
            if (active && (sessionStatus === "idle" || sessionStatus === "analyzing")) {
                setTimeout(() => { if (active) try { recognition.start(); } catch (e) { } }, 300);
            }
        };

        try { recognition.start(); } catch (e) { }

        return () => {
            active = false;
            if (sessionStatus === "analyzing") spoken.endRun(); // for example when the language changes
            if (recognitionRef.current) {
                try {
                    recognitionRef.current.onstart = null;
                    recognitionRef.current.onresult = null;
                    recognitionRef.current.onend = null;
                    recognitionRef.current.onerror = null;
                    recognitionRef.current.abort();
                } catch (e) { }
            }
        };
    }, [sessionStatus, recognitionLang, isStreamOn]);

    // AI Question Generation
    useEffect(() => {
        let active = true;
        const fetchQuestion = async () => {
            if (sessionStatus !== "idle") return;
            setIsGeneratingQuestion(true);
            try {
                const res = await authFetch('/api/confidence-coach/generate-questions', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ scenarioType: scenarioCategory, difficulty: difficulty, previousQuestions: previousQuestions })
                });
                const data = await res.json();
                if (active) {
                    setQuestion(data.success && data.question ? data.question : `Please provide your best response for a typical ${scenarioCategory} scenario.`);
                    if (data.success && data.question) setPreviousQuestions(prev => [...prev, data.question]);
                }
            } catch (err) {
                if (active) setQuestion(`Please provide your best response for a typical ${scenarioCategory} scenario.`);
            } finally {
                if (active) setIsGeneratingQuestion(false);
            }
        };
        fetchQuestion();
        return () => { active = false; };
    }, [scenarioCategory, difficulty, sessionStatus]);

    // Live Timer
    const [timeElapsed, setTimeElapsed] = useState(0);
    useEffect(() => {
        let interval;
        if (sessionStatus === "analyzing" && startTime) {
            interval = setInterval(() => {
                setTimeElapsed(Math.floor((Date.now() - startTime) / 1000));
            }, 1000);
        } else {
            setTimeElapsed(0);
        }
        return () => clearInterval(interval);
    }, [sessionStatus, startTime]);

    const startSession = async () => {
        // Also checked here, because a voice command can call this while the button is disabled
        if (sessionStatus !== "idle" || !streamRef.current || isGeneratingQuestion || !question) return;
        setSessionId(crypto.randomUUID());
        setStartTime(Date.now());
        transcriptRef.current?.reset();
        setUserAnswer("");
        userAnswerRef.current = "";
        setInterimAnswer("");
        interimAnswerRef.current = "";
        setFinalScore(null);
        setFinalDataPayload(null);
        setAudioStats(null);
        setMlStats({
            faceFrames: 0,
            lookingFrames: 0,
            postures: [],
            postureTotal: 0,
            postureFrames: 0,
            positiveFrames: 0,
            tenseFrames: 0,
            emotionMeasuredFrames: 0,
            currentPostureRatio: 0,
            handFrames: 0,
            visibleHandFrames: 0
        });
        setAiFeedback([]);
        setAiFeedbackError(false);
        setLiveMetrics({ eyeContact: 0, posture: 0, pitch: 0, energy: 0, pace: 0, wpm: 0, isSpeaking: false });

        setSessionStatus("analyzing");

        const audioAnalyzer = new AudioAnalyzer();
        audioAnalyzerRef.current = audioAnalyzer;
        try {
            await audioAnalyzer.start(streamRef.current);
        } catch (e) {
            console.error("Audio Analyzer Start Error:", e);
        }

        if (videoRef.current) {
            mediaPipeCleanupRef.current = startMediaPipeStream(videoRef.current, (results) => {
                setMlStats(prev => {
                    // -1 means nobody was seen, which counts as 0
                    const postureTotal = prev.postureTotal + Math.max(0, results.postureScore);
                    const postureFrames = prev.postureFrames + 1;
                    const recentLooks = [...(prev.recentLooks || []), results.looking].slice(-30);

                    return {
                        ...prev,
                        recentLooks,
                        faceFrames: prev.faceFrames + 1,
                        lookingFrames: prev.lookingFrames + (results.looking ? 1 : 0),
                        postures: [...prev.postures, results.postureScore].slice(-20), // only for the live bar
                        postureTotal,
                        postureFrames,
                        positiveFrames: prev.positiveFrames + (results.emotion === "positive" ? 1 : 0),
                        tenseFrames: prev.tenseFrames + (results.emotion === "tense" ? 1 : 0),
                        emotionMeasuredFrames: prev.emotionMeasuredFrames + (results.emotion !== "neutral" ? 1 : 0),
                        currentPostureRatio: postureTotal / (postureFrames * 100), // the whole session
                        handFrames: prev.handFrames + 1,
                        visibleHandFrames: prev.visibleHandFrames + (results.handsVisible ? 1 : 0)
                    };
                });
            });
        }
    };

    const fetchAiFeedback = async (metrics, transcript, questionText, scenario = scenarioCategory, level = difficulty, forSession = sessionId) => {
        if (!metrics) return;
        setIsGeneratingFeedback(true);
        setAiFeedbackError(false);
        setAiFeedback([]); // Clear old feedback immediately
        try {
            const res = await authFetch('/api/confidence-coach/generate-feedback', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    sessionId: forSession,
                    metrics,
                    scenarioType: scenario,
                    difficulty: level,
                    question: questionText || question,
                    userTranscript: transcript || userAnswer
                })
            });
            const data = await res.json();
            if (data.success && Array.isArray(data.feedback) && data.feedback.length > 0) {
                setAiFeedback(data.feedback);
            } else {
                setAiFeedbackError(true);
            }
        } catch (err) {
            console.error("❌ Failed to fetch AI feedback:", err);
            setAiFeedbackError(true);
        } finally {
            setIsGeneratingFeedback(false);
        }
    };

    const fetchRecommendedTraining = async (metrics) => {
        setIsLoadingTraining(true);
        try {
            // 1. Find weakest area
            const candidates = [
                { name: 'eyeContact', value: metrics.eyeContact, cat: 'posture' },
                { name: 'posture', value: metrics.posture, cat: 'posture' },
                { name: 'vocalStability', value: metrics.vocalStability, cat: 'communication' },
                { name: 'pacing', value: metrics.pacing, cat: 'communication' }
            ];

            // Sort ascending to get lowest score
            candidates.sort((a, b) => a.value - b.value);
            const weakArea = candidates[0];
            const categoryKey = weakArea.cat;

            // 2. Get playlist IDs for this category
            const playlistIds = CATEGORY_MAP[categoryKey];
            if (!playlistIds) throw new Error("Category not found");

            // 3. Fetch playlist details from our API
            const res = await authFetch(`/api/micro-learning/playlists?ids=${playlistIds}`);
            if (!res.ok) throw new Error("Failed to fetch playlists");

            const data = await res.json();
            if (Array.isArray(data) && data.length > 0) {
                // 4. Pick a random playlist from the results
                const randomPlaylist = data[Math.floor(Math.random() * data.length)];
                setRecommendedTraining({
                    ...randomPlaylist,
                    categoryKey: categoryKey,
                    weakMetric: weakArea.name
                });
            }
        } catch (err) {
            console.error("❌ Failed to fetch recommended training:", err);
            setRecommendedTraining(null);
        } finally {
            setIsLoadingTraining(false);
        }
    };

    const endSession = () => {
        if (sessionStatus !== "analyzing") return;
        setSessionStatus("ended");

        if (mediaPipeCleanupRef.current) {
            mediaPipeCleanupRef.current();
            mediaPipeCleanupRef.current = null;
        }

        let audioMetrics = { avgVolume: 0, volumeVariance: 0, avgPitch: 0, avgEnergy: 0, pitchStability: 0, energyTrend: "Stable" };
        if (audioAnalyzerRef.current) {
            audioMetrics = audioAnalyzerRef.current.stop();
            audioAnalyzerRef.current = null;
        }
        setAudioStats(audioMetrics);

        // Crucial Fix: Completely shut down the camera/mic hardware hardware when the session ends
        if (streamRef.current) {
            streamRef.current.getTracks().forEach(track => track.stop());
            streamRef.current = null;
            setStream(null);
        }
        if (videoRef.current) {
            videoRef.current.srcObject = null;
        }

        const endTimeStamp = Date.now();
        const timeTaken = Math.floor((endTimeStamp - startTime) / 1000);

        // Filler Word Detection
        const fillerWords = ["um", "uh", "err", "like", "actually", "basically", "you know", "literally", "sort of", "kind of", "i mean"];
        const fillerTranscript = userAnswerRef.current.toLowerCase();
        let fillerCount = 0;
        fillerWords.forEach(word => {
            const regex = new RegExp(`\\b${word}\\b`, 'g');
            const matches = fillerTranscript.match(regex);
            if (matches) fillerCount += matches.length;
        });

        // Combine state, ref, AND interim (words being processed but not committed as 'final').
        // At session end, the last spoken words often sit in the interim buffer.
        const stateTranscript = userAnswer || "";
        const refTranscript = userAnswerRef.current || "";
        const interimAtEnd = interimAnswerRef.current || "";

        // Use longest confirmed transcript, then append interim words
        const baseTranscript = stateTranscript.length >= refTranscript.length ? stateTranscript : refTranscript;
        const finalTranscript = (baseTranscript + " " + interimAtEnd).trim();

        const wordCount = finalTranscript.length > 0 ? finalTranscript.trim().split(/\s+/).filter(w => w.length > 0).length : 0;
        const durationMin = timeTaken / 60;
        const finalWPM = durationMin > 0 ? Math.round(wordCount / durationMin) : 0;

        // --- SCENARIO-BASED WEIGHTED SCORING ---
        const weights = SCENARIO_WEIGHTS[scenarioCategory] || SCENARIO_WEIGHTS["Job Interview"];
        const difficultyMultiplier = difficulty === "Expert" ? 2.0 : (difficulty === "Intermediate" ? 1.5 : 1.0);

        // 1. Eye Contact (EC)
        // Beginner: 70% EC = 1.0 score. Expert: 90% EC = 1.0 score.
        const ecThreshold = difficulty === "Expert" ? 0.9 : (difficulty === "Intermediate" ? 0.8 : 0.7);
        const lookingRatio = mlStats.faceFrames > 0 ? (mlStats.lookingFrames / mlStats.faceFrames) : 0;
        const eyeContactScore = Math.min(1.0, lookingRatio / ecThreshold);
        const eyeContactPts = eyeContactScore * weights.eyeContact;

        // 2. Presence & Posture (P)
        const posturePts = mlStats.currentPostureRatio * weights.posture;

        // 3. Emotion Calibration (E)
        let emotionScore = 0.5; // neutral start
        if (mlStats.faceFrames > 0) {
            const positiveRatio = mlStats.positiveFrames / mlStats.faceFrames;
            const tenseRatio = mlStats.tenseFrames / mlStats.faceFrames;
            // Expert is stricter on tense expressions
            const tensePenaltyFactor = difficulty === "Expert" ? 2.0 : 1.5;
            emotionScore = Math.min(1.0, Math.max(0.2, 0.5 + (positiveRatio * 2.0) - (tenseRatio * tensePenaltyFactor)));
        }
        const emotionPts = emotionScore * weights.emotion;

        // 4. Vocal Performance (V)
        const vocalPts = (audioMetrics.pitchStability / 100) * weights.vocal;

        // 5. Pacing Performance (W)
        const pacingScore = paceOf(finalWPM).score;
        const pacingPts = pacingScore * weights.pacing;

        // Deductions for fillers
        // Filler penalty is much harsher on Expert
        const fillerRate = (fillerCount / (wordCount || 1));
        const baseFillerPenalty = fillerRate * 50;
        const fillerPenalty = Math.min(3.0, baseFillerPenalty * difficultyMultiplier);

        let totalScore = eyeContactPts + posturePts + emotionPts + vocalPts + pacingPts;
        totalScore -= fillerPenalty;

        const finalCalculatedScore = Math.min(10.0, Math.max(1.0, Math.round(totalScore * 10) / 10));
        setFinalScore(finalCalculatedScore);

        const payload = {
            moduleId: "confidenceCoach",
            gameType: "voice",
            sessionId: sessionId || crypto.randomUUID(),
            question: question,
            userAnswer: finalTranscript || "(No transcript captured)",
            correctAnswer: "completed",
            isCorrect: true,
            score: finalCalculatedScore,
            timeTaken: timeTaken,
            scenario: scenarioCategory,
            difficulty,
            metrics: {
                eyeContact: Math.round(lookingRatio * 100),
                posture: Math.round(mlStats.currentPostureRatio * 100),
                emotion: dominantExpression(mlStats),
                vocalStability: audioMetrics.pitchStability,
                pacing: Math.round(pacingScore * 100),
                wpm: Math.round(finalWPM),
                fillers: fillerCount // Added fillers here
            },
            meta: {
                fillers: fillerCount,
                wordCount: wordCount,
                wpm: Math.round(finalWPM),
                pitchStability: audioMetrics.pitchStability,
                energyTrend: audioMetrics.energyTrend
            }
        };

        setFinalDataPayload(payload);
        setIsGeneratingFeedback(true);
        setIsGeneratingIdeal(true);
        fetchRecommendedTraining(payload.metrics);
        // Saved first, because the feedback is stored with the session
        saveCoachSession(payload).finally(() => {
            fetchAiFeedback(payload.metrics, finalTranscript, question, scenarioCategory, difficulty, payload.sessionId);
            fetchIdealAnswer(question, finalTranscript, scenarioCategory, difficulty, payload.sessionId);
        });
    };
    useEffect(() => {
        startSessionRef.current = startSession;
        endSessionRef.current = endSession;
    });

    const saveCoachSession = async (payload) => {
        try {
            const res = await authFetch('/api/confidence-coach/session', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });
            // 409: an earlier try did arrive
            if (!res.ok && res.status !== 409) throw new Error(`Status ${res.status}`);
            setSavedSessionId(payload.sessionId);
            pipSay(`Saved: ${payload.score}/10. Pick one thing to improve next time.`, { mood: "cheer" });
        } catch (err) {
            console.error("❌ Failed to save session:", err);
            toast.error("Your session could not be saved.", {
                duration: Infinity,
                action: { label: "Try again", onClick: () => saveCoachSession(payload) },
            });
        }
    };

    const fetchIdealAnswer = async (questionText, transcript, scenario = scenarioCategory, level = difficulty, forSession = sessionId) => {
        if (!questionText) return;
        setIsGeneratingIdeal(true);
        setIdealAnswer(null);
        try {
            const res = await authFetch('/api/confidence-coach/ideal-answer', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    sessionId: forSession,
                    question: questionText,
                    userTranscript: transcript || '',
                    scenarioType: scenario,
                    difficulty: level
                })
            });
            const data = await res.json();
            if (data.success) {
                setIdealAnswer({ idealAnswer: data.idealAnswer, annotation: data.annotation });
            }
        } catch (err) {
            console.error('❌ Failed to generate ideal answer:', err);
        } finally {
            setIsGeneratingIdeal(false);
        }
    };

    const getProgressColor = (value) => {
        if (value < 40) return "bg-red-500";
        if (value < 70) return "bg-orange-400";
        return "bg-green-500";
    };

    return (
        <div className="w-full h-fit lg:h-full flex flex-col lg:flex-row gap-4 overflow-y-auto lg:overflow-hidden pb-4 lg:pb-0 custom-scroll">

            {sessionStatus === "ended" ? (
                /* ── RESULTS LAYOUT: two full-width panels side by side ── */
                <>
                    {/* LEFT RESULTS PANEL: Score + Metrics + AI Feedback */}
                    <div className="w-full lg:w-[55%] bg-card rounded-xl border border-border flex flex-col shadow-sm lg:overflow-y-auto custom-scroll">
                        <div className="p-5 lg:p-6 flex flex-col gap-6">
                            {finalScore === null ? (
                                <div className="flex-1 flex flex-col items-center justify-center space-y-4 min-h-[60vh]">
                                    <Loader2 size={48} className="text-primary animate-spin" />
                                    <h2 className="text-2xl font-black uppercase tracking-widest animate-pulse">Analyzing...</h2>
                                </div>
                            ) : (
                                <>
                                    {/* Score Hero */}
                                    <div className="bg-primary/5 p-8 rounded-3xl border border-primary/20 shadow-xl relative overflow-hidden">
                                        <div className="relative z-10 flex flex-col items-center text-center">
                                            <span className="text-[10px] font-black uppercase tracking-[0.4em] mb-4 text-primary">Holistic Confidence Score</span>
                                            <div className="flex items-baseline gap-2 mb-4">
                                                <span className="text-8xl font-black leading-none text-primary">{finalScore}</span>
                                                <span className="text-2xl font-bold text-primary">/10</span>
                                            </div>
                                            <div className="flex items-center gap-4 text-[10px] font-bold text-muted-foreground uppercase tracking-widest">
                                                <span>Scenario: <span className="text-primary">{scenarioCategory}</span></span>
                                                <div className="w-1 h-1 rounded-full bg-border"></div>
                                                <span>Difficulty: <span className="text-primary">{difficulty}</span></span>
                                                <div className="w-1 h-1 rounded-full bg-border"></div>
                                                <span>Duration: <span className="text-primary">{finalDataPayload?.timeTaken}s</span></span>
                                            </div>
                                        </div>
                                    </div>

                                    {savedSessionId && savedSessionId === finalDataPayload?.sessionId && (
                                        <SessionRewards key={savedSessionId} className="shrink-0" />
                                    )}

                                    {/* 6-Card Metrics Grid */}
                                    <div className="grid grid-cols-3 gap-3">
                                        <div className="bg-secondary/20 p-4 rounded-2xl border border-border flex flex-col items-center text-center">
                                            <span className="text-[10px] text-muted-foreground uppercase font-black tracking-widest mb-2">Eye Contact</span>
                                            <span className="text-xl font-black text-primary mb-0.5">
                                                {finalDataPayload?.metrics?.eyeContact ?? 0}%
                                            </span>
                                            <span className="text-[9px] text-muted-foreground font-bold">Looking at camera</span>
                                        </div>
                                        <div className="bg-secondary/20 p-4 rounded-2xl border border-border flex flex-col items-center text-center">
                                            <span className="text-[10px] text-muted-foreground uppercase font-black tracking-widest mb-2">Expression</span>
                                            <span className="text-xl font-black text-primary mb-0.5">
                                                {finalDataPayload?.metrics?.emotion || 'Neutral'}
                                            </span>
                                            <span className="text-[9px] text-muted-foreground font-bold">Dominant emotion</span>
                                        </div>
                                        <div className="bg-secondary/20 p-4 rounded-2xl border border-border flex flex-col items-center text-center">
                                            <span className="text-[10px] text-muted-foreground uppercase font-black tracking-widest mb-2">Posture</span>
                                            <span className="text-xl font-black text-primary mb-0.5">
                                                {Math.round(mlStats.currentPostureRatio * 100) > 60 ? 'Strong' : (Math.round(mlStats.currentPostureRatio * 100) > 30 ? 'Moderate' : 'Weak')}
                                            </span>
                                            <span className="text-[9px] text-muted-foreground font-bold">{Math.round(mlStats.currentPostureRatio * 100)}% avg</span>
                                        </div>
                                        <div className="bg-secondary/20 p-4 rounded-2xl border border-border flex flex-col items-center text-center">
                                            <span className="text-[10px] text-muted-foreground uppercase font-black tracking-widest mb-2">Speaking Pace</span>
                                            <span className="text-xl font-black text-primary mb-0.5">
                                                {paceOf(finalDataPayload?.meta?.wpm).label}
                                            </span>
                                            <span className="text-[9px] text-muted-foreground font-bold">{Math.round(finalDataPayload?.meta?.wpm || 0)} WPM</span>
                                        </div>
                                        <div className="bg-secondary/20 p-4 rounded-2xl border border-border flex flex-col items-center text-center">
                                            <span className="text-[10px] text-muted-foreground uppercase font-black tracking-widest mb-2">Fillers</span>
                                            <span className="text-xl font-black text-primary mb-0.5">{finalDataPayload?.meta?.fillers || 0}</span>
                                            <span className="text-[9px] text-muted-foreground font-bold">Um, uh, like...</span>
                                        </div>
                                        <div className="bg-secondary/20 p-4 rounded-2xl border border-border flex flex-col items-center text-center">
                                            <span className="text-[10px] text-muted-foreground uppercase font-black tracking-widest mb-2">Clarity</span>
                                            <span className="text-xl font-black text-primary mb-0.5">
                                                {(() => {
                                                    const wordsCount = (finalDataPayload?.meta?.wordCount || 1);
                                                    const fillersPerWord = (finalDataPayload?.meta?.fillers || 0) / wordsCount;
                                                    const pitchBase = Math.min(100, audioStats?.pitchStability || 50);
                                                    const fillerPenalty = Math.round(fillersPerWord * 200);
                                                    return Math.max(0, Math.round(pitchBase - fillerPenalty)) + '%';
                                                })()}
                                            </span>
                                            <span className="text-[9px] text-muted-foreground font-bold">Linguistic clarity</span>
                                        </div>
                                    </div>

                                    {/* Vocal Pacing Details */}
                                    <div className="bg-secondary/10 rounded-2xl p-5 border border-border">
                                        <div className="flex justify-between items-center mb-3">
                                            <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Vocal Pacing Details</span>
                                            <span className="text-xs font-black text-primary">{Math.round(finalDataPayload?.meta?.wpm || 0)} WPM</span>
                                        </div>
                                        <div className="grid grid-cols-2 gap-x-8 gap-y-3">
                                            <div className="flex justify-between items-center text-[10px]">
                                                <span className="text-muted-foreground font-bold">Pitch Stability</span>
                                                <span className={audioStats?.pitchStability > 70 ? 'text-green-800 dark:text-green-400 font-black' : 'text-red-700 dark:text-red-400 font-black'}>{audioStats?.pitchStability || 0}%</span>
                                            </div>
                                            <div className="flex justify-between items-center text-[10px]">
                                                <span className="text-muted-foreground font-bold">Fillers / 100 words</span>
                                                <span className="text-green-800 dark:text-green-400 font-black">{((finalDataPayload?.meta?.fillers || 0) / (Math.max(1, (finalDataPayload?.meta?.wordCount || 1)) / 100)).toFixed(1)}</span>
                                            </div>
                                            <div className="flex justify-between items-center text-[10px]">
                                                <span className="text-muted-foreground font-bold">Energy Trend</span>
                                                <span className="text-green-800 dark:text-green-400 font-black">{audioStats?.energyTrend || 'Stable'}</span>
                                            </div>
                                            <div className="flex justify-between items-center text-[10px]">
                                                <span className="text-muted-foreground font-bold">Pitch Stability</span>
                                                <span className={audioStats?.pitchStability > 70 ? 'text-green-800 dark:text-green-400 font-black' : 'text-orange-800 dark:text-orange-300 font-black'}>{audioStats?.pitchStability > 70 ? 'Stable' : 'Variable'}</span>
                                            </div>
                                        </div>
                                    </div>

                                    {/* AI Areas for Improvement */}
                                    <div className="space-y-4">
                                        <div className="flex items-center justify-between">
                                            <h3 className="text-sm font-black uppercase tracking-widest text-muted-foreground">Areas for Improvement</h3>
                                        </div>
                                        <div className="grid gap-3">
                                            {isGeneratingFeedback ? (
                                                <div className="space-y-3">
                                                    {[1, 2, 3].map(i => (
                                                        <div key={i} className="h-24 bg-secondary/5 rounded-xl animate-pulse flex gap-4 p-4 border border-border/50">
                                                            <div className="w-10 h-10 rounded-lg bg-secondary/10 shrink-0" />
                                                            <div className="flex-1 space-y-2">
                                                                <div className="h-3 w-24 bg-secondary/10 rounded" />
                                                                <div className="h-4 w-full bg-secondary/10 rounded" />
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            ) : aiFeedback.length > 0 ? (
                                                aiFeedback.map((item, idx) => (
                                                    <div key={idx} className="bg-primary/5 border border-primary/20 p-4 rounded-xl flex gap-4 items-start shadow-sm hover:shadow-md transition-shadow group">
                                                        <div className="bg-primary/10 p-2 rounded-lg text-primary group-hover:bg-primary-strong group-hover:text-white transition-colors">
                                                            {(() => {
                                                                const iconType = (item.iconType || 'zap').toLowerCase();
                                                                if (iconType.includes('camera') || iconType.includes('video')) return <Video size={18} />;
                                                                if (iconType.includes('mic') || iconType.includes('voice')) return <Mic size={18} />;
                                                                if (iconType.includes('activity')) return <Activity size={18} />;
                                                                if (iconType.includes('eye')) return <Eye size={18} />;
                                                                if (iconType.includes('trending')) return <TrendingUp size={18} />;
                                                                return <Zap size={18} />;
                                                            })()}
                                                        </div>
                                                        <div className="space-y-1">
                                                            <p className="text-xs font-black uppercase opacity-60 tracking-tight">{item.title}</p>
                                                            <p className="text-sm font-medium leading-relaxed">{item.description}</p>
                                                        </div>
                                                    </div>
                                                ))
                                            ) : aiFeedbackError ? (
                                                <div className="p-6 border-2 border-dashed border-red-500/30 rounded-2xl flex flex-col items-center text-center bg-red-500/5">
                                                    <p className="text-sm font-bold text-red-700 dark:text-red-400 uppercase tracking-widest mb-3">AI Connection Failed</p>
                                                    <button onClick={() => fetchAiFeedback(finalDataPayload?.metrics, finalDataPayload?.userAnswer, finalDataPayload?.question)} className="px-5 py-2 bg-red-500 text-white rounded-xl font-bold text-xs hover:scale-105 transition-transform">
                                                        Try Again
                                                    </button>
                                                </div>
                                            ) : (
                                                <div className="p-6 border-2 border-dashed border-primary/30 rounded-2xl flex flex-col items-center text-center bg-primary/5">
                                                    <Loader2 size={28} className="text-primary animate-spin mb-3" />
                                                    <p className="text-xs font-black text-primary uppercase tracking-widest">Generating coaching tips...</p>
                                                    <button onClick={() => fetchAiFeedback(finalDataPayload?.metrics, finalDataPayload?.userAnswer, finalDataPayload?.question)} className="mt-3 px-4 py-1.5 bg-primary/10 text-primary border border-primary/20 rounded-xl font-bold text-xs hover:bg-primary-strong hover:text-white transition-all">
                                                        Taking too long? Retry
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                        {!isGeneratingFeedback && finalDataPayload && (
                                            <div className="flex justify-center mt-1">
                                                <button onClick={() => fetchAiFeedback(finalDataPayload.metrics, finalDataPayload.userAnswer, finalDataPayload.question)} className="text-xs font-bold text-muted-foreground hover:text-primary flex items-center gap-1.5 px-4 py-2 rounded-lg border border-border hover:border-primary/30 transition-all">
                                                    <Zap size={12} /> Regenerate AI Feedback
                                                </button>
                                            </div>
                                        )}
                                    </div>

                                    {/* Recommended Training */}
                                    <div className="bg-secondary/10 rounded-3xl p-6 border border-border overflow-hidden relative group min-h-28 flex flex-col justify-center">
                                        {isLoadingTraining ? (
                                            <div className="flex flex-col items-center justify-center space-y-3 py-2">
                                                <Loader2 size={24} className="text-primary animate-spin" />
                                                <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest">Finding best training for you...</p>
                                            </div>
                                        ) : recommendedTraining ? (
                                            <>
                                                <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:opacity-20 transition-opacity">
                                                    <TrendingUp size={80} />
                                                </div>
                                                <h3 className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-4">
                                                    Improve your {METRIC_DISPLAY_NAMES[recommendedTraining.weakMetric] || 'Skills'}
                                                </h3>
                                                <div className="flex gap-4 items-center">
                                                    <div className="w-24 h-16 bg-black rounded-lg overflow-hidden shrink-0 relative border border-white/10">
                                                        <img src={recommendedTraining.snippet.thumbnails?.high?.url || recommendedTraining.snippet.thumbnails?.medium?.url} className="w-full h-full object-cover" alt="Training Thumbnail" />
                                                        <div className="absolute inset-0 flex items-center justify-center bg-black/40">
                                                            <Play size={12} fill="white" className="text-white" />
                                                        </div>
                                                    </div>
                                                    <div className="space-y-1">
                                                        <p className="text-sm font-black leading-tight line-clamp-1">{recommendedTraining.snippet.title}</p>
                                                        <p className="text-[10px] font-medium text-muted-foreground">{recommendedTraining.snippet.channelTitle}</p>
                                                        <Link href={`/micro-learning/playlist/${recommendedTraining.id}`} className="text-[10px] font-black text-primary hover:underline flex items-center gap-1 mt-1 uppercase">
                                                            Start Micro-Learning Course →
                                                        </Link>
                                                    </div>
                                                </div>
                                            </>
                                        ) : (
                                            <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest text-center">Complete more sessions to get personalized training.</p>
                                        )}
                                    </div>

                                    <button
                                        onClick={() => {
                                            if (urlSessionId) {
                                                // This was a review: leave it for a new session, where the camera is off
                                                window.location.href = '/confidence-coach';
                                                return;
                                            }
                                            setSessionStatus('idle');
                                            setFinalScore(null);
                                            setAiFeedback([]);
                                            setIdealAnswer(null);
                                        }}
                                        className="w-full py-5 bg-primary-strong text-primary-foreground rounded-2xl font-black hover:brightness-110 active:scale-[0.98] transition-all flex justify-center items-center gap-3 shadow-xl shadow-primary/20"
                                    >
                                        PRACTICE AGAIN
                                    </button>
                                </>
                            )}
                        </div>
                    </div>

                    {/* RIGHT RESULTS PANEL: Transcript + Ideal Answer */}
                    <div className="w-full lg:w-[45%] bg-card rounded-xl border border-border flex flex-col shadow-sm lg:overflow-y-auto custom-scroll">
                        <div className="p-5 lg:p-6 flex flex-col gap-6 h-full">
                            {/* Question asked */}
                            <div className="border border-border bg-secondary/20 p-5 rounded-2xl relative">
                                <div className="absolute -top-3 left-4 bg-card px-2 text-[10px] font-black uppercase tracking-[0.2em] text-muted-foreground">Question Asked</div>
                                <p className="text-sm font-semibold leading-relaxed">&quot;{finalDataPayload?.question || question}&quot;</p>
                            </div>

                            {/* User's Transcript */}
                            <div className="flex flex-col flex-1">
                                <h3 className="text-[10px] font-black uppercase tracking-[0.3em] text-muted-foreground mb-3">Your Answer (Transcript)</h3>
                                <div className="bg-secondary/30 rounded-2xl border border-border p-5 flex-1 min-h-32 max-h-56 overflow-y-auto custom-scroll">
                                    {finalDataPayload?.userAnswer && finalDataPayload.userAnswer !== '(No transcript captured)' ? (
                                        <p className="text-sm font-medium leading-relaxed">{finalDataPayload.userAnswer}</p>
                                    ) : (
                                        <p className="text-sm text-muted-foreground italic">No speech was captured during this session.</p>
                                    )}
                                </div>
                                {idealAnswer?.annotation && (
                                    <div className="mt-3 px-4 py-3 bg-amber-500/10 border border-amber-500/20 rounded-xl">
                                        <p className="text-xs font-bold text-amber-800 dark:text-amber-400 uppercase tracking-wide mb-1">AI Coach Note</p>
                                        <p className="text-xs text-muted-foreground leading-relaxed">{idealAnswer.annotation}</p>
                                    </div>
                                )}
                            </div>

                            {/* Ideal Answer */}
                            <div className="flex flex-col flex-1">
                                <div className="flex items-center justify-between mb-3">
                                    <h3 className="text-[10px] font-black uppercase tracking-[0.3em] text-muted-foreground">What AI Would Say</h3>
                                    {!isGeneratingIdeal && idealAnswer && (
                                        <button
                                            onClick={() => fetchIdealAnswer(finalDataPayload?.question || question, finalDataPayload?.userAnswer)}
                                            className="text-[10px] font-bold text-muted-foreground hover:text-primary flex items-center gap-1 transition-colors"
                                        >
                                            <Zap size={10} /> Regenerate
                                        </button>
                                    )}
                                </div>
                                <div className="bg-primary/5 rounded-2xl border border-primary/20 p-5 flex-1 min-h-40 overflow-y-auto custom-scroll">
                                    {isGeneratingIdeal ? (
                                        <div className="flex flex-col items-center justify-center h-full py-6 space-y-3">
                                            <Loader2 size={28} className="text-primary animate-spin" />
                                            <p className="text-xs font-black text-primary uppercase tracking-widest animate-pulse">Crafting ideal response...</p>
                                        </div>
                                    ) : idealAnswer?.idealAnswer ? (
                                        <p className="text-sm font-medium leading-relaxed whitespace-pre-line">{idealAnswer.idealAnswer}</p>
                                    ) : (
                                        <div className="flex flex-col items-center justify-center h-full py-6 space-y-3">
                                            <Loader2 size={28} className="text-primary animate-spin" />
                                            <p className="text-xs font-black text-primary uppercase tracking-widest animate-pulse">Crafting ideal response...</p>
                                            <button
                                                onClick={() => fetchIdealAnswer(finalDataPayload?.question || question, finalDataPayload?.userAnswer)}
                                                className="mt-2 px-4 py-1.5 bg-primary/10 text-primary border border-primary/20 rounded-xl font-bold text-xs hover:bg-primary-strong hover:text-white transition-all"
                                            >
                                                Taking too long? Retry
                                            </button>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>
                </>
            ) : (
                /* ── LIVE / IDLE LAYOUT: Camera left, Controls right ── */
                <>
                    {/* Left Panel: Video Feed */}
                    <div className="w-full lg:w-[60%] min-h-[40vh] lg:min-h-0 bg-black rounded-xl overflow-hidden relative shadow-lg border border-border flex items-center justify-center shrink-0 lg:shrink">
                        <video
                            ref={videoRef}
                            autoPlay
                            playsInline
                            muted
                            className="w-full flex-1 h-full object-cover transform scale-x-[-1]"
                        />

                        {!isStreamOn && sessionStatus === "idle" && (
                            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center text-white">
                                <p className="text-sm font-medium max-w-sm">Your video stays in your browser and is never sent.</p>
                                <div className="flex flex-wrap items-center justify-center gap-3">
                                    <button
                                        onClick={turnOnCamera}
                                        disabled={isAskingCamera}
                                        className="px-5 py-3 bg-primary-strong text-primary-foreground rounded-xl font-bold text-sm flex items-center gap-2 disabled:opacity-60"
                                    >
                                        {isAskingCamera ? <Loader2 size={18} className="animate-spin" /> : <Video size={18} />}
                                        {isAskingCamera ? "Waiting for permission..." : "Turn on camera"}
                                    </button>
                                    {cameraProblem && <p role="alert" className="text-sm text-red-300 max-w-xs">{cameraProblem}</p>}
                                </div>
                            </div>
                        )}

                        {isStreamOn && sessionStatus === "idle" && (
                            <button
                                onClick={turnOffCamera}
                                className="absolute bottom-4 left-1/2 -translate-x-1/2 bg-black/60 backdrop-blur-md px-4 py-2 rounded-full text-white border border-white/20 text-sm font-bold hover:bg-black/80"
                            >
                                Turn off camera
                            </button>
                        )}

                        <div className="absolute top-4 left-4 flex gap-2">
                            <div className="bg-black/50 backdrop-blur-md px-3 py-1.5 rounded-full flex items-center gap-2 text-white border border-white/10 text-sm">
                                <Video size={16} className={isCameraEnabled ? 'text-green-400' : 'text-red-400'} />
                                <span>{isCameraEnabled ? 'Camera Active' : 'No Camera'}</span>
                            </div>
                        </div>

                        {sessionStatus === "analyzing" && (
                            <div className="absolute top-4 right-4 bg-red-500/80 backdrop-blur-md px-4 py-1.5 rounded-full flex items-center gap-2 text-white text-sm font-bold animate-pulse shadow-lg">
                                <div className="w-2.5 h-2.5 rounded-full bg-white"></div>
                                RECORDING
                            </div>
                        )}
                    </div>

                    {/* Right Panel: Controls & Instructions */}
                    <div className="w-full lg:w-[40%] bg-card rounded-xl border border-border flex flex-col shadow-sm flex-1 lg:overflow-y-auto custom-scroll">
                <div className="p-5 lg:p-6 flex flex-col flex-1">

                    {sessionStatus === "idle" && (
                        <div className="flex flex-col h-full justify-between">
                            <div>
                                <h2 className="flex items-center gap-3 text-3xl font-black mb-2 tracking-tight">
                                    <Pip size={44} className="shrink-0" />
                                    Confidence Coach
                                </h2>
                                <p className="text-muted-foreground mb-8">Master your presence with real-time AI feedback.</p>

                                <div className="flex flex-col sm:flex-row gap-4 mb-4">
                                    <div className="flex-1 min-w-0">
                                        <label className="block text-sm font-medium mb-2">Scenario Type</label>
                                        <Select 
                                            value={scenarioCategory} 
                                            onValueChange={setScenarioCategory}
                                            disabled={isGeneratingQuestion}
                                        >
                                            <SelectTrigger aria-label="Scenario" className="w-full h-12 rounded-xl bg-secondary/20 border-border font-bold">
                                                <SelectValue placeholder="Select Scenario" />
                                            </SelectTrigger>
                                            <SelectContent className="rounded-xl bg-card border-border">
                                                {scenarios.map(s => (
                                                    <SelectItem key={s} value={s} className="rounded-lg font-medium">{s}</SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <label className="block text-sm font-medium mb-2">Difficulty</label>
                                        <Select 
                                            value={difficulty} 
                                            onValueChange={setDifficulty}
                                            disabled={isGeneratingQuestion}
                                        >
                                            <SelectTrigger aria-label="Difficulty" className="w-full h-12 rounded-xl bg-secondary/20 border-border font-bold">
                                                <SelectValue placeholder="Select Difficulty" />
                                            </SelectTrigger>
                                            <SelectContent className="rounded-xl bg-card border-border">
                                                {["Beginner", "Intermediate", "Expert"].map(level => (
                                                    <SelectItem key={level} value={level} className="rounded-lg font-medium">{level}</SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                </div>

                                {isGeneratingQuestion ? (
                                    <div className="text-sm font-medium text-primary animate-pulse mb-8 flex items-center gap-3 bg-primary/5 p-4 rounded-xl border border-primary/10">
                                        <Loader2 size={18} className="animate-spin" /> Crafting your challenge...
                                    </div>
                                ) : (
                                    <div className="border border-border bg-secondary/20 p-5 rounded-2xl mb-8 shadow-inner relative group">
                                        <div className="absolute -top-3 left-4 bg-background px-2 text-[10px] font-black uppercase tracking-[0.2em] text-muted-foreground">Practice Question</div>
                                        <p className="text-lg font-semibold leading-relaxed">&quot;{question}&quot;</p>
                                    </div>
                                )}

                                <div className="bg-secondary/40 rounded-2xl p-5 mb-4 border border-border">
                                    <h3 className="font-bold flex items-center gap-2 mb-3 text-sm">
                                        <Mic size={18} className="text-primary" /> VOICE COMMANDS
                                    </h3>
                                    <div className="grid grid-cols-2 gap-3">
                                        <div className="text-xs bg-background p-3 rounded-lg border border-border">
                                            <span className="text-muted-foreground block mb-1">TO START</span>
                                            <span className="font-bold">&quot;Start&quot;</span>
                                        </div>
                                        <div className="text-xs bg-background p-3 rounded-lg border border-border">
                                            <span className="text-muted-foreground block mb-1">TO END</span>
                                            <span className="font-bold">&quot;End this speech&quot;</span>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <button
                                onClick={startSession}
                                disabled={!isCameraEnabled || isGeneratingQuestion || !question}
                                className="w-full py-5 bg-primary-strong text-primary-foreground rounded-2xl font-black text-lg shadow-xl hover:-translate-y-0.5 active:translate-y-0 transition-all flex justify-center items-center gap-3 group disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:translate-y-0"
                            >
                                {isGeneratingQuestion ? (
                                    <Loader2 size={24} className="animate-spin" />
                                ) : (
                                    <Play fill="currentColor" size={24} className="group-hover:scale-110 transition-transform" />
                                )}
                                {isGeneratingQuestion ? "PREPARING..." : "BEGIN SESSION"}
                            </button>
                            {!isCameraEnabled && (
                                <p className="text-xs text-muted-foreground text-center mt-2">Turn on the camera to begin.</p>
                            )}
                        </div>
                    )}

                    {sessionStatus === "analyzing" && (
                        <div className="flex flex-col h-full">
                            <div className="flex-1 space-y-6">
                                <div className="flex items-center justify-between">
                                    <h2 className="text-xl font-black uppercase tracking-tighter text-primary">Live Analysis</h2>
                                    <Badge variant="outline" className="font-mono text-lg bg-secondary/50 px-3 py-1">
                                        {timeElapsed}s
                                    </Badge>
                                </div>

                                {/* LIVE BREAKDOWN */}
                                <div className="space-y-4 bg-secondary/10 p-5 rounded-2xl border border-border">
                                    <h3 className="text-[10px] font-black uppercase tracking-[0.3em] text-muted-foreground mb-4">Live Breakdown</h3>

                                    <div className="space-y-4">
                                        {[
                                            { label: "Eye Contact", value: liveMetrics.eyeContact, icon: <Eye size={14} /> },
                                            { label: "Posture", value: liveMetrics.posture, icon: <TrendingUp size={14} /> },
                                            { label: "Pitch", value: liveMetrics.pitch, icon: <Activity size={14} /> },
                                            { label: "Energy", value: liveMetrics.energy, icon: <Zap size={14} /> },
                                            { label: "Pace", value: liveMetrics.pace, icon: <TrendingUp size={14} /> }
                                        ].map((m) => (
                                            <div key={m.label} className="space-y-1.5">
                                                <div className="flex items-center justify-between text-xs font-bold">
                                                    <div className="flex items-center gap-2 opacity-70">
                                                        {m.icon} {m.label}
                                                    </div>
                                                    <span>{m.value}%</span>
                                                </div>
                                                <Progress value={m.value} aria-label={m.label} className="h-2" indicatorClassName={getProgressColor(m.value)} />
                                            </div>
                                        ))}
                                    </div>

                                    <div className="pt-4 mt-4 border-t border-border flex items-center justify-between">
                                        <div className="text-xs font-bold text-muted-foreground">Speaking Pace</div>
                                        <div className="flex items-center gap-3">
                                            <span className="text-sm font-black text-primary">{liveMetrics.wpm} WPM</span>
                                            <Badge variant={liveMetrics.isSpeaking ? "default" : "secondary"} className="text-[10px] h-5 px-2">
                                                {liveMetrics.isSpeaking ? "Speaking" : "No Speech"}
                                            </Badge>
                                        </div>
                                    </div>
                                </div>

                                <div className="bg-secondary/30 rounded-2xl border border-border overflow-hidden flex flex-col">
                                    <h3 className="text-[10px] font-black uppercase tracking-[0.3em] text-muted-foreground px-5 pt-4 pb-2 bg-secondary/50 border-b border-border">Live Transcript</h3>
                                    <div className="p-5 overflow-y-auto max-h-40">
                                        <p className="text-sm font-medium leading-relaxed">
                                            {userAnswer} <span className="text-primary italic animate-pulse">{interimAnswer}</span>
                                        </p>
                                    </div>
                                </div>
                            </div>

                            <button
                                onClick={endSession}
                                className="w-full py-5 bg-destructive/10 text-red-700 dark:text-red-400 border-2 border-destructive/20 rounded-2xl font-black text-lg shadow-lg hover:bg-red-700 hover:text-white dark:hover:text-white transition-all flex justify-center items-center gap-3 mt-6"
                            >
                                <Square fill="currentColor" size={24} />
                                END SPEECH
                            </button>
                        </div>
                    )}

                </div>
            </div>
                </>
            )}
        </div>
    );
}


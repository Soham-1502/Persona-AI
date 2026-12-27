"use client";

import { cn } from "@/lib/utils";
import { Mic, Send, Sparkles, Volume2, Square } from "lucide-react";
import { useState, useRef, useEffect } from "react";

import { toast } from "sonner";

import { authFetch } from "@/lib/auth-client";
import { avatarSpeech } from "@/lib/avatar-speech";
import { chooseVoice, speak, stopSpeaking, useCanSpeak, voicesFor, watchVoices } from "@/lib/speak";
import { conversationOf } from "@/lib/mentor-chat";
import { readEvents } from "@/lib/sse";
import SessionRewards from "@/app/components/pip/SessionRewards";
import { UrgentHelp } from "@/app/components/socialmentor/UrgentHelp";
import { pipSay, progressChanged } from "@/lib/pip";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

// Outside the component: only called when a message is sent, never while drawing
const newMessageId = (after = 0) => (Date.now() + after).toString();

// Shown in the chat in place of a reply, with a button to try again. Never saved or sent to the AI.
const failedNote = (text) => ({ id: `failed-${Date.now()}`, role: "ai", text: `⚠️ ${text}`, timestamp: new Date(), failed: true });

export function ChatInterface({ onAvatarStateChange, onListeningChange, sessionId, initialMessages, onNewChat, avatarType = "male", t }) {
    const [input, setInput] = useState("");
    const [messages, setMessages] = useState([]);
    const [currentSessionId, setCurrentSessionId] = useState("");
    const [isListening, setIsListening] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [showWrapUp, setShowWrapUp] = useState(false);
    const [announcement, setAnnouncement] = useState(""); // the finished reply, for screen readers
    const [voices, setVoices] = useState([]);
    const [chosenVoices, setChosenVoices] = useState({}); // the voice the user picked for each mentor
    const speechSupported = useCanSpeak();
    const mentorVoices = voicesFor(voices, avatarType);
    const chosenVoice = chosenVoices[avatarType] || chooseVoice(voices, { gender: avatarType }).voice?.name || "";
    // Read when the reply arrives, because the mentor can be switched while it is on its way
    const voiceRef = useRef({});
    const messagesEndRef = useRef(null);
    const abortControllerRef = useRef(null);
    const saveQueueRef = useRef(Promise.resolve());
    const sessionStartTimeRef = useRef(null);
    const recognitionRef = useRef(null);
    const isMicEnabledRef = useRef(false);

    useEffect(() => {
        if (initialMessages && initialMessages.length > 0) {
            // Restore from history
            const history = conversationOf(initialMessages).map(m => ({ ...m, timestamp: new Date(m.timestamp) }));
            const unanswered = history.at(-1)?.role === "user";
            setMessages(unanswered ? [...history, failedNote("Your last message has no reply yet.")] : history);
            setCurrentSessionId(sessionId);
            sessionStartTimeRef.current = Date.now();
        } else {
            // New Session
            setMessages([
                {
                    id: "1",
                    role: "ai",
                    text: "Hello! I'm your Social Mentor. I can help you practice tricky social situations.",
                    timestamp: new Date(),
                },
            ]);
            setCurrentSessionId(sessionId || Date.now().toString());
            sessionStartTimeRef.current = Date.now();
        }

        return () => {
            setAnnouncement("");
            if (abortControllerRef.current) {
                abortControllerRef.current.abort();
            }
            stopSpeaking();
            avatarSpeech.stop();
            onAvatarStateChange?.("idle");
        };
    }, [sessionId, initialMessages]);

    // Saves run one after another, so an older copy never replaces a newer one
    const saveToDB = (sid, msgs) => {
        const save = async () => {
            try {
                const res = await authFetch('/api/mentor/history', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ sessionId: sid, messages: conversationOf(msgs) })
                });
                // 410: the chat was deleted while this save was waiting
                if (!res.ok && res.status !== 410) throw new Error(`Status ${res.status}`);
            } catch (e) {
                console.error('Failed to save the chat:', e);
                toast.error("This chat could not be saved. It will be tried again with your next message.", { id: "chat-save" });
            }
        };
        saveQueueRef.current = saveQueueRef.current.then(save);
    };

    const scrollToBottom = () => {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    };

    useEffect(() => {
        scrollToBottom();
    }, [messages]);

    useEffect(() => watchVoices(setVoices), []);

    useEffect(() => {
        voiceRef.current = { gender: avatarType, name: chosenVoices[avatarType] };
    }, [avatarType, chosenVoices]);

    // Speech Recognition
    useEffect(() => {
        if (typeof window !== "undefined") {
            if (!("webkitSpeechRecognition" in window) && !("SpeechRecognition" in window)) {
                console.warn("Speech Recognition not supported");
                return;
            }

            const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
            const recognition = new SpeechRecognition();
            recognition.continuous = true;
            recognition.interimResults = true;
            recognition.lang = "en-US";

            recognition.onstart = () => setIsListening(true);
            recognition.onend = () => {
                // If it was supposed to be listening but stopped (timeout/silence), restart it
                if (isMicEnabledRef.current) {
                    try {
                        recognition.start();
                    } catch (e) {
                        console.error("Mic restart failed:", e);
                        setIsListening(false);
                    }
                } else {
                    setIsListening(false);
                }
            };
            recognition.onerror = (event) => {
                console.error("Speech recognition error:", event.error);
                if (event.error === 'not-allowed') {
                    isMicEnabledRef.current = false;
                    setIsListening(false);
                }
            };
            recognition.onnomatch = () => { };
            recognition.onresult = (event) => {
                let finalTranscript = '';
                for (let i = event.resultIndex; i < event.results.length; ++i) {
                    if (event.results[i].isFinal) {
                        finalTranscript += event.results[i][0].transcript;
                    }
                }
                if (finalTranscript) {
                    setInput((prev) => (prev ? prev + " " + finalTranscript : finalTranscript));
                }
            };

            recognitionRef.current = recognition;

            return () => {
                // Without this, onend starts listening again after the user has left the page
                isMicEnabledRef.current = false;
                recognition.onend = null;
                recognition.abort();
            };
        }
    }, []);

    useEffect(() => {
        onListeningChange?.(isListening);
    }, [isListening, onListeningChange]);

    const toggleListening = () => {
        const recognition = recognitionRef.current;
        if (!recognition) return;
        if (isListening) {
            isMicEnabledRef.current = false;
            recognition.stop();
        } else {
            isMicEnabledRef.current = true;
            try {
                recognition.start();
            } catch (e) {
                console.error("Failed to start recognition:", e);
                setIsListening(false);
                isMicEnabledRef.current = false;
            }
        }
    };

    // Safely stop ALL talking
    const stopTalking = () => {
        stopSpeaking();
        avatarSpeech.stop();
        onAvatarStateChange?.("idle");
    };

    // Speak with a voice of the browser. The avatar's mouth follows the words.
    const handleSpeakMessage = (text) => {
        stopTalking();
        const rate = 1.05; // slightly faster for a natural feel
        speak(text, {
            ...voiceRef.current,
            rate,
            onStart: () => {
                avatarSpeech.startText(text, rate);
                onAvatarStateChange?.("talking");
            },
            onWord: (char) => avatarSpeech.word(char),
            onEnd: () => {
                avatarSpeech.stop();
                onAvatarStateChange?.("idle");
            },
        });
    };

    // Switching the mentor ends what the other one was saying
    useEffect(() => stopTalking, [avatarType]);

    const handleSend = () => {
        if (!input.trim() || isLoading) return;
        const userMsg = {
            id: newMessageId(),
            role: "user",
            text: input,
            timestamp: new Date(),
        };
        const history = [...conversationOf(messages), userMsg];
        setInput("");
        // Saved before the reply arrives, so the message is kept even if there is none
        saveToDB(currentSessionId, history);
        askMentor(history);
    };

    const retryReply = () => {
        if (!isLoading) askMentor(conversationOf(messages));
    };

    // Gets the reply to the last message of `history`
    const askMentor = async (history) => {
        stopTalking();
        setAnnouncement("");
        setIsLoading(true);
        onAvatarStateChange?.("thinking");

        const aiMsg = {
            id: newMessageId(1),
            role: "ai",
            text: "",
            timestamp: new Date(),
        };
        setMessages([...history, aiMsg]);

        try {
            abortControllerRef.current = new AbortController();

            const response = await authFetch("/api/mentor", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ messages: history }),
                signal: abortControllerRef.current.signal,
            });

            if (!response.ok) {
                const { message } = await response.json().catch(() => ({}));
                throw new Error(response.status === 401
                    ? "Your login has ended. Please log in again."
                    : message || "Something went wrong. Please try again.");
            }

            // Handle streaming
            let reply = "";

            for await (const data of readEvents(response.body)) {
                if (data === '[DONE]') break;
                const { content } = JSON.parse(data);
                if (!content) continue;
                reply += content;
                setMessages((prev) =>
                    prev.map((msg) => (msg.id === aiMsg.id ? { ...msg, text: reply } : msg))
                );
            }
            if (!reply.trim()) throw new Error("The mentor sent an empty reply. Please try again.");

            setIsLoading(false);
            setAnnouncement(reply);
            saveToDB(currentSessionId, [...history, { ...aiMsg, text: reply, timestamp: new Date() }]);
            saveQueueRef.current.then(progressChanged);
            const turns = history.filter((m) => m.role === "user").length;
            if (turns % 5 === 0) pipSay(`${turns} messages in. Try saying your favourite line out loud once.`, { mood: "cheer" });
            handleSpeakMessage(reply);
        } catch (error) {
            setIsLoading(false);
            stopTalking(); // Always reset avatar on error

            if (error.name === 'AbortError') return;

            console.error("Error:", error);
            setMessages([...history, failedNote(
                error instanceof TypeError ? "Can't reach the server. Check your connection and try again." : error.message
            )]);
        }
    };

    const handleKeyPress = (e) => {
        if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            handleSend();
        }
    };

    return (
        <div className="flex flex-col h-full overflow-hidden" style={{ backgroundColor: 'transparent' }}>
            {/* Header */}
            <div
                className="p-4 border-b flex items-center justify-between z-10 transition-colors"
                style={{ backgroundColor: t.glassBg, borderColor: t.separator }}
            >
                <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl flex items-center justify-center shadow-lg" style={{ backgroundColor: t.btnPrimaryBg }}>
                        <Sparkles className="w-5 h-5 text-white" />
                    </div>
                    <div className="flex flex-col">
                        <h1 className="font-syne font-bold text-lg leading-tight" style={{ color: t.textPrimary }}>Social Mentor</h1>
                        <div className="flex items-center gap-2">
                            <p className="text-[10px] font-bold uppercase tracking-widest" style={{ color: t.textMuted }}>
                                {isLoading ? "🤔 Thinking..." : "✓ Synchronized"}
                            </p>
                            <div className="flex items-center gap-0">
                                {speechSupported && mentorVoices.length > 0 && (
                                    <>
                                        <select
                                            value={chosenVoice} aria-label="Voice"
                                            onChange={(e) => setChosenVoices((prev) => ({ ...prev, [avatarType]: e.target.value }))}
                                            suppressHydrationWarning
                                            className="text-[9px] font-bold uppercase bg-transparent border-none focus:ring-0 cursor-pointer p-0 h-auto -mr-1"
                                            style={{ color: t.primary }}
                                        >
                                            {mentorVoices.map(v => (
                                                <option key={v.name} value={v.name} className="bg-white dark:bg-slate-900 text-black dark:text-white">
                                                    {v.name.replace('Microsoft', '').replace('Google', '').trim()}
                                                </option>
                                            ))}
                                        </select>
                                        <button
                                            onClick={() => handleSpeakMessage("Hello, I am your social mentor.")}
                                            suppressHydrationWarning
                                            className="p-1 hover:bg-white/10 rounded-full transition-colors"
                                            title="Test Voice" aria-label="Test voice"
                                            style={{ color: t.primary }}
                                        >
                                            <Volume2 className="w-3 h-3" />
                                        </button>
                                    </>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
                <div className="flex items-center gap-2">
                {messages.some((m) => m.role === "user") && (
                    <button
                        onClick={() => setShowWrapUp(true)}
                        suppressHydrationWarning
                        className="px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider border transition-all hover:scale-105 active:scale-95"
                        style={{ borderColor: t.btnPrimaryBg, color: t.textPrimary }}
                    >
                        Wrap up
                    </button>
                )}
                <button
                    onClick={onNewChat}
                    suppressHydrationWarning
                    className="px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider transition-all shadow-md hover:scale-105 active:scale-95"
                    style={{ backgroundColor: t.btnPrimaryBg, color: '#fff' }}
                >
                    + New
                </button>
                </div>
            </div>

            {/* Messages */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4 scrollbar-thin scrollbar-thumb-border">
                {messages.map((msg) => (
                    <div
                        key={msg.id}
                        className={cn(
                            "flex w-full",
                            msg.role === "user" ? "justify-end" : "justify-start"
                        )}
                    >
                        <div
                            className={cn(
                                "flex max-w-[90%] sm:max-w-[85%] flex-col gap-1 p-4 rounded-[20px] text-sm sm:text-base shadow-xl group relative border transition-all duration-300",
                                msg.role === "user"
                                    ? "rounded-tr-none"
                                    : "rounded-tl-none border-white/20"
                            )}
                            style={msg.role === "user" ? {
                                backgroundColor: 'rgba(255, 255, 255, 0.08)',
                                borderColor: 'rgba(255, 255, 255, 0.12)',
                                color: t.textPrimary,
                                boxShadow: '0 8px 32px 0 rgba(31, 38, 135, 0.07)'
                            } : {
                                backgroundColor: 'rgba(147, 76, 240, 0.15)',
                                color: t.textPrimary,
                                borderColor: 'rgba(147, 76, 240, 0.25)',
                                boxShadow: '0 8px 32px 0 rgba(31, 38, 135, 0.1)'
                            }}
                        >
                            <p className="whitespace-pre-wrap leading-relaxed">{msg.text}</p>
                            {msg.failed && (
                                <button
                                    onClick={retryReply}
                                    disabled={isLoading}
                                    className="self-start mt-1 px-3 py-1.5 rounded-lg text-xs font-bold text-white hover:brightness-110 transition-all disabled:opacity-50"
                                    style={{ backgroundColor: t.btnPrimaryBg }}
                                >
                                    Try again
                                </button>
                            )}
                            <div className="flex items-center justify-between mt-2">
                                {speechSupported && msg.role === "ai" && !msg.failed && !isLoading && msg.text && (
                                    <div className="flex items-center gap-2">
                                        <button
                                            onClick={(e) => { e.stopPropagation(); handleSpeakMessage(msg.text); }}
                                            suppressHydrationWarning
                                            className="text-[10px] hover:text-white hover:bg-white/20 px-1.5 py-0.5 rounded flex items-center gap-1 bg-white/10"
                                            title="Listen to message again" aria-label="Listen"
                                            style={{ color: t.textPrimary }}
                                        >
                                            <Volume2 className="w-3 h-3" /> <span className="hidden sm:inline">Listen</span>
                                        </button>
                                        <button
                                            onClick={(e) => { e.stopPropagation(); stopTalking(); }}
                                            suppressHydrationWarning
                                            className="text-[10px] hover:text-red-300 hover:bg-red-500/30 px-1.5 py-0.5 rounded flex items-center gap-1 bg-white/10"
                                            title="Stop Speaking" aria-label="Stop"
                                            style={{ color: t.textPrimary }}
                                        >
                                            <Square className="w-3 h-3 fill-current" /> <span className="hidden sm:inline">Stop</span>
                                        </button>
                                    </div>
                                )}
                                {msg.text && (
                                    <span className={cn(
                                        "text-[10px] ml-auto",
                                        msg.role === "user" && "mt-1"
                                    )} style={{ color: t.textMuted }}>
                                        {msg.timestamp.toLocaleTimeString([], {
                                            hour: "2-digit",
                                            minute: "2-digit",
                                        })}
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>
                ))}

                {isLoading && (
                    <div className="flex justify-start">
                        <div className="p-4 rounded-2xl rounded-tl-none shadow-lg border" style={{ backgroundColor: 'rgba(147, 76, 240, 0.1)', borderColor: 'rgba(147, 76, 240, 0.2)' }}>
                            <div className="flex gap-1.5">
                                <span className="w-2 h-2 bg-primary rounded-full animate-bounce" style={{ animationDelay: '0ms' }}></span>
                                <span className="w-2 h-2 bg-primary rounded-full animate-bounce" style={{ animationDelay: '150ms' }}></span>
                                <span className="w-2 h-2 bg-primary rounded-full animate-bounce" style={{ animationDelay: '300ms' }}></span>
                            </div>
                        </div>
                    </div>
                )}

                <div ref={messagesEndRef} />
            </div>

            {/* Read out once, when the whole reply is there */}
            <p className="sr-only" aria-live="polite">{announcement}</p>

            {/* Input Area */}
            <div className="p-4 border-t" style={{ backgroundColor: t.glassBg, borderColor: t.separator }}>
                <div className="relative flex items-center gap-2 max-w-4xl mx-auto">
                    <button
                        onClick={toggleListening}
                        disabled={isLoading}
                        suppressHydrationWarning
                        className={cn(
                            "p-3.5 rounded-2xl transition-all duration-300 shadow-lg",
                            isListening
                                ? "bg-red-500 text-white animate-pulse"
                                : "hover:bg-black/5 dark:hover:bg-white/5",
                            isLoading && "opacity-50 cursor-not-allowed"
                        )}
                        style={!isListening ? { backgroundColor: t.btnSecondaryBg, color: t.textPrimary, border: `1px solid ${t.cardBorder}` } : {}}
                        title="Toggle Voice Input" aria-label="Voice input"
                        aria-pressed={isListening}
                    >
                        <Mic className="w-5 h-5" />
                    </button>

                    <div className="flex-1 relative">
                        <input
                            value={input}
                            onChange={(e) => setInput(e.target.value)}
                            onKeyDown={handleKeyPress}
                            disabled={isLoading}
                            suppressHydrationWarning
                            placeholder={isLoading ? "Neural processing..." : "Share your thoughts..."} aria-label="Message"
                            className="w-full border focus:ring-2 focus:ring-offset-2 rounded-2xl p-3.5 text-sm sm:text-base placeholder:text-gray-400 transition-all shadow-inner"
                            style={{
                                backgroundColor: 'rgba(255, 255, 255, 0.05)',
                                borderColor: 'rgba(255, 255, 255, 0.1)',
                                color: t.textPrimary,
                                "--tw-ring-color": t.primary + '55'
                            }}
                        />
                    </div>

                    <button
                        onClick={handleSend} aria-label="Send message"
                        disabled={!input.trim() || isLoading}
                        suppressHydrationWarning
                        className="p-3.5 rounded-2xl transition-all shadow-lg hover:scale-105 active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                        style={{ backgroundColor: t.btnPrimaryBg, color: '#fff' }}
                    >
                        <Send className="w-5 h-5" />
                    </button>
                </div>
                <UrgentHelp color={t.textPrimary} />
            </div>

            <Dialog open={showWrapUp} onOpenChange={setShowWrapUp}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Nice conversation</DialogTitle>
                    </DialogHeader>
                    {showWrapUp && <SessionRewards />}
                </DialogContent>
            </Dialog>
        </div>
    );
}

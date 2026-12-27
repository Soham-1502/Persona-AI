"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Header from '@/app/components/shared/header/Header.jsx';
import { ChatInterface } from "@/app/components/socialmentor/ChatInterface/ChatInterface.jsx";
import dynamic from "next/dynamic";
import { History, X, Trash2, Search, RefreshCw, Archive, ArchiveRestore } from "lucide-react";

import { authFetch } from "@/lib/auth-client";
import { toast } from "sonner";
import { DeleteHistoryAlert } from "@/app/components/socialmentor/DeleteHistoryAlert";
import { useTheme } from "next-themes";
import NoiseMesh from '@/app/components/inquizzo/NoiseMesh';
import { cn } from "@/lib/utils";
import SoftOrb from '@/app/components/shared/SoftOrb';

// The 3D code is big, so it is only loaded on this page and not while other pages prepare their links
const AvatarExperience = dynamic(
    () => import("@/app/components/socialmentor/Avatar/AvatarExperience.jsx").then((m) => m.AvatarExperience),
    { ssr: false }
);

const newSessionId = () => Date.now().toString();

export default function SocialMentorPage() {
    const { resolvedTheme } = useTheme();
    const isLight = resolvedTheme === 'light';
    const [mounted, setMounted] = useState(false);

    const [avatarState, setAvatarState] = useState("idle"); // idle, thinking or talking
    const [isListening, setIsListening] = useState(false);
    const [avatarType, setAvatarType] = useState("male");

    // Starts with the mentor chosen during onboarding
    useEffect(() => {
        authFetch('/api/preferences')
            .then((res) => (res.ok ? res.json() : null))
            .then((data) => data?.preferences.mentor && setAvatarType(data.preferences.mentor))
            .catch(() => {});
    }, []);

    const [showHistory, setShowHistory] = useState(false);
    const [sessions, setSessions] = useState([]);
    const [nextCursor, setNextCursor] = useState(null);
    const [listError, setListError] = useState(false);
    const [openingId, setOpeningId] = useState(null); // the chat being loaded
    const [query, setQuery] = useState(""); // what is searched for, a moment after typing
    // Only the answer to the latest request counts
    const listRequest = useRef(0);
    const openRequest = useRef(0);
    const openingRef = useRef(null);
    const [activeSessionId, setActiveSessionId] = useState(null);
    const [activeMessages, setActiveMessages] = useState(null);
    const [isDeleting, setIsDeleting] = useState(false);
    const [searchQuery, setSearchQuery] = useState("");
    const [activeTab, setActiveTab] = useState("active");
    const [isRefreshing, setIsRefreshing] = useState(false);

    // Premium Theme Tokens (Synced with Inquizzo)
    const t = isLight ? {
        pageBg: '#E8E0F0',
        primary: '#643e99',
        primaryLight: '#8D86C9',
        accent: '#D6CA98',
        mint: '#CEF9F2',
        steel: '#AFC1D6',
        glassBg: 'rgba(171, 146, 191, 0.04)',
        glassBorder: 'rgba(101, 90, 124, 0.15)',
        glassHoverBg: 'rgba(144, 103, 198, 0.08)',
        cardBg: 'rgba(175, 193, 214, 0.08)',
        cardBorder: 'rgba(101, 90, 124, 0.15)',
        cardInnerBg: 'rgba(206, 249, 242, 0.15)',
        textPrimary: '#242038',
        textSecondary: '#53486a',
        textMuted: '#53486a',
        textSubtle: '#643e99',
        btnPrimaryBg: '#8257b8',
        btnPrimaryHover: '#6f47a3',
        btnSecondaryBg: 'rgba(171, 146, 191, 0.18)',
        btnSecondaryBorder: 'rgba(101, 90, 124, 0.3)',
        btnSecondaryText: '#242038',
        orb1: 'rgba(171, 146, 191, 0.4)',
        orb2: 'rgba(175, 193, 214, 0.45)',
        orb3: 'rgba(206, 249, 242, 0.5)',
        statBg: 'rgba(206, 249, 242, 0.35)',
        separator: 'rgba(101, 90, 124, 0.15)',
    } : {
        pageBg: null,
        primary: '#bb9af7',
        primaryLight: '#934cf0',
        accent: '#bb9af7',
        mint: '#934cf0',
        steel: '#934cf0',
        glassBg: 'rgba(147, 76, 240, 0.02)',
        glassBorder: 'rgba(255, 255, 255, 0.08)',
        glassHoverBg: 'rgba(255, 255, 255, 0.04)',
        cardBg: 'rgba(147, 76, 240, 0.02)',
        cardBorder: 'rgba(255, 255, 255, 0.08)',
        cardInnerBg: 'rgba(24, 16, 34, 0.15)',
        textPrimary: '#ffffff',
        textSecondary: '#ffffff',
        textMuted: '#94A3B8',
        textSubtle: '#94A3B8',
        btnPrimaryBg: '#8a45e6',
        btnPrimaryHover: 'rgba(147, 76, 240, 0.9)',
        btnSecondaryBg: 'rgba(147, 76, 240, 0.03)',
        btnSecondaryBorder: 'rgba(255, 255, 255, 0.08)',
        btnSecondaryText: '#CBD5E1',
        orb1: 'rgba(147, 76, 240, 0.4)',
        orb2: 'rgba(79, 70, 229, 0.4)',
        orb3: 'rgba(88, 28, 135, 0.2)',
        statBg: 'rgba(24, 16, 34, 0.15)',
        separator: 'rgba(255, 255, 255, 0.03)',
    };

    useEffect(() => {
        setMounted(true);
    }, []);

    // Ensure session ID is always stable
    useEffect(() => {
        if (!activeSessionId) {
            setActiveSessionId(Date.now().toString());
        }
    }, []);

    // Load preference on mount
    useEffect(() => {
        const saved = localStorage.getItem("social-mentor-avatar");
        if (saved) setAvatarType(saved);
    }, []);

    // Helper to change and persist
    const changeAvatar = (type) => {
        setAvatarType(type);
        localStorage.setItem("social-mentor-avatar", type);
    };

    useEffect(() => {
        const timer = setTimeout(() => setQuery(searchQuery.trim()), 300);
        return () => clearTimeout(timer);
    }, [searchQuery]);

    // A page of the open tab's chats: the first one, or the one after `cursor`
    const fetchHistory = useCallback(async (cursor) => {
        const request = ++listRequest.current;
        setIsRefreshing(true);
        setListError(false);
        if (!cursor) {
            setSessions([]);
            setNextCursor(null);
        }
        try {
            const params = new URLSearchParams({ archived: activeTab === "archived" });
            if (query) params.set("q", query);
            if (cursor) params.set("cursor", cursor);
            const res = await authFetch(`/api/mentor/history?${params}`);
            if (!res.ok) throw new Error(`Status ${res.status}`);
            const { data, nextCursor: next } = await res.json();
            if (request !== listRequest.current) return;
            setSessions(prev => cursor
                ? [...prev, ...data.filter(chat => !prev.some(shown => shown.sessionId === chat.sessionId))]
                : data);
            setNextCursor(next);
        } catch (error) {
            console.error("Failed to fetch history:", error.message);
            if (request === listRequest.current) setListError(true);
        } finally {
            if (request === listRequest.current) setIsRefreshing(false);
        }
    }, [activeTab, query]);

    useEffect(() => {
        if (!showHistory) return;
        const timer = setTimeout(fetchHistory);
        return () => clearTimeout(timer);
    }, [showHistory, fetchHistory]);

    const toggleArchiveSession = async (session, e) => {
        e.stopPropagation();
        try {
            const res = await authFetch('/api/mentor/history/archive', {
                method: 'PATCH',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    sessionId: session.sessionId,
                    isArchived: !session.isArchived
                })
            });
            if (!res.ok) throw new Error(`Status ${res.status}`);
            setSessions(prev => prev.filter(s => s.sessionId !== session.sessionId));
        } catch (error) {
            console.error("Failed to archive/unarchive session:", error.message);
            toast.error("Could not move the chat. Please try again.");
        }
    };

    // A chat that is still loading is no longer wanted
    const dropOpening = () => {
        openRequest.current++;
        openingRef.current = null;
        setOpeningId(null);
    };

    const handleSessionDeleted = (sessionId) => {
        setSessions(prev => prev.filter(s => s.sessionId !== sessionId));
        if (sessionId === openingRef.current) dropOpening();
        // The open chat was deleted: the next message starts a new one. The history stays open.
        if (sessionId === activeSessionId) openNewSession();
    };

    const loadSession = async ({ sessionId }) => {
        if (sessionId === openingRef.current) return;
        dropOpening();
        if (sessionId === activeSessionId) {
            setShowHistory(false);
            return;
        }
        const request = openRequest.current;
        openingRef.current = sessionId;
        setOpeningId(sessionId);
        try {
            const res = await authFetch(`/api/mentor/history?sessionId=${encodeURIComponent(sessionId)}`);
            if (!res.ok) throw new Error(`Status ${res.status}`);
            const { data } = await res.json();
            if (request !== openRequest.current) return;
            // Both together: with the ID alone, the next message would replace the saved chat
            setActiveSessionId(data.sessionId);
            setActiveMessages(data.messages);
            setShowHistory(false);
        } catch (error) {
            console.error("Failed to open the chat:", error.message);
            if (request === openRequest.current) toast.error("Could not open this chat. Please try again.");
        } finally {
            if (request === openRequest.current) dropOpening();
        }
    };

    const openNewSession = () => {
        dropOpening();
        setActiveSessionId(newSessionId());
        setActiveMessages(null);
    };

    const startNewSession = () => {
        openNewSession();
        setShowHistory(false);
    };

    const toggleHistory = () => {
        if (showHistory) dropOpening();
        setShowHistory(!showHistory);
    };

    const today = new Date().toLocaleDateString('en-GB', {
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        year: 'numeric'
    });

    if (!mounted) return null;

    return (
        <div className={cn("relative h-screen font-dm flex flex-col transition-colors duration-500 overflow-hidden", !isLight && "iq-mesh-bg")} style={isLight ? { backgroundColor: t.pageBg } : undefined}>
            <NoiseMesh />

            {/* Ambient background orbs */}
            {isLight ? (
                <div className="fixed inset-0 pointer-events-none overflow-hidden text-center">
                    <SoftOrb size={500} blur={100} color="#AB92BF" className="absolute -top-24 -left-24 animate-pulse" style={{ opacity: 0.55 }} />
                    <SoftOrb size={450} blur={100} color="#AFC1D6" className="absolute -bottom-16 -right-16" style={{ opacity: 0.6 }} />
                    <SoftOrb size={400} blur={100} color="#CEF9F2" className="absolute top-[25%] right-[5%]" style={{ opacity: 0.7 }} />
                </div>
            ) : (
                <div className="fixed inset-0 pointer-events-none overflow-hidden text-center z-0">
                    <SoftOrb size={400} blur={80} color={t.orb1} className="absolute -top-20 -left-20 animate-pulse" />
                    <SoftOrb size={300} blur={80} color={t.orb2} className="absolute bottom-10 right-10" />
                    <SoftOrb size={250} blur={80} color={t.orb3} className="absolute top-1/2 left-1/3" />
                </div>
            )}
            {/* Header Section */}
            <div className="sticky top-0 z-50 w-full shrink-0">
                <Header
                    DateValue="Interactive"
                    onDateChange={() => { }}
                    tempDate={today}
                    showDateFilter={false}
                />
            </div>

            {/* Main Content Area */}
            <div className="flex-1 p-2 px-3 flex flex-col lg:flex-row gap-3 overflow-hidden min-h-0">

                {/* Left Panel: Chat Interface */}
                <section
                    className="w-full lg:w-[68%] lg:max-w-[68%] flex-shrink-0 flex flex-col rounded-[24px] border shadow-2xl overflow-hidden order-2 lg:order-1 h-[60%] lg:h-full transition-all duration-300 min-w-0"
                    style={{ backgroundColor: t.glassBg, borderColor: t.glassBorder }}
                >
                    <ChatInterface
                        onAvatarStateChange={setAvatarState}
                        onListeningChange={setIsListening}
                        sessionId={activeSessionId}
                        initialMessages={activeMessages}
                        onNewChat={startNewSession}
                        avatarType={avatarType}
                        t={t}
                    />
                </section>

                {/* Right Panel: 3D Avatar Space or History */}
                <section
                    className="w-full lg:w-[32%] lg:max-w-[32%] flex-shrink-0 rounded-[24px] border relative overflow-hidden flex flex-col order-1 lg:order-2 h-[40%] lg:h-full min-h-[300px] transition-all duration-300 shadow-2xl min-w-0"
                    style={{ backgroundColor: t.glassBg, borderColor: t.glassBorder }}
                >

                    {/* Status Badge & History Toggle */}
                    <div className="absolute top-2 sm:top-4 right-2 sm:right-4 z-20 flex flex-col items-end gap-2">
                        {!showHistory && (
                            <div className="flex bg-white/5 dark:bg-black/20 p-0.5 sm:p-1 rounded-lg border border-white/10 shadow-lg scale-90 sm:scale-100 origin-right">
                                <button
                                    onClick={() => changeAvatar("male")} aria-pressed={avatarType === "male"}
                                    className={`px-2 sm:px-3 py-1 text-[9px] sm:text-[10px] font-bold uppercase tracking-wider rounded transition-all ${avatarType === "male" ? "bg-primary-strong text-white shadow-md" : "text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/5"}`}
                                >
                                    Male
                                </button>
                                <button
                                    onClick={() => changeAvatar("female")} aria-pressed={avatarType === "female"}
                                    className={`px-2 sm:px-3 py-1 text-[9px] sm:text-[10px] font-bold uppercase tracking-wider rounded transition-all ${avatarType === "female" ? "bg-primary-strong text-white shadow-md" : "text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/5"}`}
                                >
                                    Female
                                </button>
                            </div>
                        )}
                        <button
                            onClick={toggleHistory}
                            className="flex items-center gap-1 px-2.5 py-1.5 text-white rounded-lg shadow-lg font-bold uppercase tracking-wider transition-all scale-90 sm:scale-100 origin-right hover:scale-105 active:scale-95 text-[10px]"
                            style={{ backgroundColor: t.btnPrimaryBg }}
                        >
                            {showHistory ? <X className="w-3.5 h-3.5" /> : <History className="w-3.5 h-3.5" />}
                            {showHistory ? "Back" : "History"}
                        </button>
                    </div>

                    {showHistory ? (
                        <div className="flex-1 w-full h-full flex flex-col p-4 sm:p-6 overflow-hidden z-10 transition-colors min-h-0">
                            <div className="flex items-center gap-2 sm:gap-4 mb-4 sm:mb-6 shrink-0 pr-20 sm:pr-32 min-w-0">
                                <h2 className="text-xl sm:text-2xl font-syne font-black flex items-center gap-2 truncate min-w-0" style={{ color: t.textPrimary }}>
                                    <History className="w-6 h-6 shrink-0" style={{ color: t.primary }} /> <span className="truncate">Session History</span>
                                </h2>
                                <button
                                    onClick={() => fetchHistory()}
                                    disabled={isRefreshing}
                                    className="p-2 transition-all disabled:opacity-50 rounded-xl"
                                    style={{ color: t.textMuted, backgroundColor: t.btnSecondaryBg }}
                                    title="Refresh History" aria-label="Refresh history"
                                >
                                    <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
                                </button>
                            </div>

                            {/* Search Bar */}
                            <div className="relative mb-6 shrink-0">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: t.textMuted }} />
                                <input
                                    type="text"
                                    placeholder="Search sessions..." aria-label="Search sessions"
                                    maxLength={100}
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    className="w-full border rounded-xl pl-10 pr-4 py-3 text-sm focus:outline-none focus:ring-2 transition-all shadow-inner"
                                    style={{
                                        backgroundColor: t.cardInnerBg,
                                        borderColor: t.cardBorder,
                                        color: t.textPrimary,
                                        "--tw-ring-color": t.primary + '55'
                                    }}
                                />
                            </div>

                            {/* Tabs */}
                            <div className="flex p-1 rounded-xl mb-6 shrink-0 shadow-sm" style={{ backgroundColor: t.btnSecondaryBg, border: `1px solid ${t.separator}` }}>
                                <button
                                    onClick={() => setActiveTab("active")} aria-pressed={activeTab === "active"}
                                    className={`flex-1 text-xs font-bold uppercase tracking-wider py-2 rounded-lg transition-all ${activeTab === "active" ? "shadow-md scale-[1.02]" : "text-muted-foreground hover:text-foreground"}`}
                                    style={activeTab === "active" ? { backgroundColor: t.btnPrimaryBg, color: '#fff' } : { color: t.textMuted }}
                                >
                                    Active
                                </button>
                                <button
                                    onClick={() => setActiveTab("archived")} aria-pressed={activeTab === "archived"}
                                    className={`flex-1 text-xs font-bold uppercase tracking-wider py-2 rounded-lg transition-all ${activeTab === "archived" ? "shadow-md scale-[1.02]" : "text-muted-foreground hover:text-foreground"}`}
                                    style={activeTab === "archived" ? { backgroundColor: t.btnPrimaryBg, color: '#fff' } : { color: t.textMuted }}
                                >
                                    Archived
                                </button>
                            </div>

                            <div className="space-y-3 overflow-y-auto flex-1 p-1 scrollbar-thin scrollbar-thumb-border min-h-0 relative">
                                {sessions.length === 0 ? (
                                    <p className="text-sm text-muted-foreground text-center py-10 italic">
                                        {isRefreshing ? "Loading..." : listError || nextCursor ? "" : query ? "No sessions match your search." : (activeTab === "archived" ? "No archived sessions." : "No past sessions found. Start a new chat!")}
                                    </p>
                                ) : (
                                    sessions.map(session => (
                                        // A click anywhere opens the chat; the title is the button for the keyboard
                                        <div
                                            key={session.sessionId}
                                            onClick={() => loadSession(session)}
                                            className="p-4 rounded-2xl border cursor-pointer transition-all hover:scale-[1.02] active:scale-[0.98] group shadow-sm relative flex flex-col min-w-0"
                                            style={{ backgroundColor: t.cardInnerBg, borderColor: t.cardBorder }}
                                        >
                                            <div className="flex justify-between items-start mb-2 min-w-0">
                                                <div className="min-w-0 flex-1 pr-2">
                                                    <button
                                                        type="button"
                                                        onClick={(e) => { e.stopPropagation(); loadSession(session); }}
                                                        className="block w-full text-left text-sm font-bold truncate transition-colors"
                                                        style={{ color: t.textPrimary }}
                                                        title={session.title}
                                                    >
                                                        {session.title || "Untitled Session"}
                                                    </button>
                                                </div>
                                                <div className="flex items-center gap-1.5 shrink-0">
                                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap" style={{ backgroundColor: t.btnSecondaryBg, color: t.textMuted }}>
                                                        {new Date(session.updatedAt).toLocaleDateString()}
                                                    </span>
                                                    <button
                                                        onClick={(e) => toggleArchiveSession(session, e)}
                                                        className="p-1.5 text-muted-foreground hover:text-primary hover:bg-primary/10 rounded-md transition-all"
                                                        title={session.isArchived ? "Unarchive" : "Archive"} aria-label={`${session.isArchived ? "Unarchive" : "Archive"} chat: ${session.title || "Untitled Session"}`}
                                                    >
                                                        {session.isArchived ? <ArchiveRestore className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
                                                    </button>
                                                    <DeleteHistoryAlert
                                                        session={session}
                                                        onSessionDeleted={handleSessionDeleted}
                                                    >
                                                        <button
                                                            onClick={(e) => e.stopPropagation()}
                                                            className="p-1.5 text-muted-foreground hover:text-red-500 hover:bg-red-500/10 rounded-md transition-all"
                                                            title="Delete History" aria-label={`Delete chat: ${session.title || "Untitled Session"}`}
                                                        >
                                                            <Trash2 className="w-3.5 h-3.5" />
                                                        </button>
                                                    </DeleteHistoryAlert>
                                                </div>
                                            </div>
                                            <p className="text-xs text-muted-foreground truncate mt-1 w-full">
                                                {session.messageCount > 1 ? `"${session.preview}"` : "New Session"}
                                            </p>
                                            <p className="text-[10px] mt-3 font-medium" style={{ color: t.primary }}>
                                                {openingId === session.sessionId ? "Opening..." : `${session.messageCount} Messages`}
                                            </p>
                                        </div>
                                    ))
                                )}
                                {listError && (
                                    <p role="alert" className="text-sm text-center py-3 text-red-600 dark:text-red-400">
                                        The history could not be loaded.{" "}
                                        <button onClick={() => fetchHistory(sessions.length ? nextCursor : null)} className="underline font-bold">
                                            Try again
                                        </button>
                                    </p>
                                )}
                                {nextCursor && !listError && (
                                    <button
                                        onClick={() => fetchHistory(nextCursor)}
                                        disabled={isRefreshing}
                                        className="w-full py-2 rounded-xl text-xs font-bold uppercase tracking-wider disabled:opacity-50"
                                        style={{ color: t.textMuted, backgroundColor: t.btnSecondaryBg }}
                                    >
                                        {isRefreshing ? "Loading..." : "Load more"}
                                    </button>
                                )}
                            </div>
                        </div>
                    ) : null}

                    {/* Only hidden while the history is open, so the 3D scene doesn't have to load again */}
                    <div className={showHistory ? "hidden" : "flex-1 w-full h-full min-h-0"}>
                        <AvatarExperience
                            state={avatarState === "idle" && isListening ? "listening" : avatarState}
                            avatarType={avatarType}
                            paused={showHistory}
                        />
                    </div>
                </section>
            </div>
        </div>
    );
}

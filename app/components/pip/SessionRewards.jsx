"use client";

import { useEffect } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { useProgress } from "@/lib/use-progress";
import Pip from "./Pip";
import { GoalRing, WeekStreak } from "./ProgressBits";

/**
 * Shown when a session ends: XP, today's goal, streak and what to do next.
 * Render it once the session is saved.
 */
export default function SessionRewards({ className = "" }) {
  const { progress, failed, reload } = useProgress();

  // The dashboard card and others read the new numbers too
  useEffect(() => {
    const timer = setTimeout(reload, 2500); // a slow save may land after the first read
    return () => clearTimeout(timer);
  }, [reload]);

  if (failed || !progress) return null;
  const { xp, streak, week, next } = progress;
  const done = xp.today >= xp.goal;

  return (
    <motion.section
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      className={`rounded-2xl border border-border bg-card p-5 text-left text-card-foreground ${className}`}
      aria-label="Your progress"
    >
      <div className="flex items-center gap-3">
        <Pip mood={done ? "cheer" : "hello"} size={56} />
        <div>
          <p className="font-bold text-foreground">{done ? "Daily goal reached!" : `${xp.goal - xp.today} XP to today's goal`}</p>
          <p className="text-sm text-muted-foreground">{xp.total} XP in total</p>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-center gap-6">
        <GoalRing today={xp.today} goal={xp.goal} size={96} />
        <WeekStreak streak={streak} week={week} />
      </div>
      <Link href={next.route} className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/10 px-4 py-3 text-sm font-semibold text-foreground transition-colors hover:bg-primary/20">
        <span>Next: {next.title}</span>
        <span className="shrink-0 text-muted-foreground">{next.name} →</span>
      </Link>
    </motion.section>
  );
}

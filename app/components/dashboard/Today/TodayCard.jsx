"use client";

import Link from "next/link";
import { ArrowRight, Clock } from "lucide-react";
import Pip from "@/app/components/pip/Pip";
import { GoalRing, WeekStreak } from "@/app/components/pip/ProgressBits";
import { Skeleton } from "@/components/ui/skeleton";
import { MODULES } from "@/lib/personalize";

function greeting(name) {
  const hour = new Date().getHours();
  const time = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  return name ? `${time}, ${name}` : time;
}

/** The top of the dashboard: what to do next, today's goal and the streak. */
export default function TodayCard({ progress, failed, onRetry }) {
  if (failed && !progress) {
    return (
      <div className="col-span-full rounded-2xl border border-border bg-card p-5 text-sm text-muted-foreground">
        Today&apos;s plan could not be loaded.{" "}
        <button type="button" onClick={onRetry} className="font-semibold text-primary hover:underline">Try again</button>
      </div>
    );
  }
  if (!progress) return <Skeleton className="col-span-full h-64 rounded-2xl" />;

  const { firstName, xp, streak, week, next, moduleOrder } = progress;
  const done = xp.today >= xp.goal;

  return (
    <section className="col-span-full grid gap-4 lg:grid-cols-4" aria-label="Today">
      <div className="flex flex-col rounded-2xl border border-primary/30 bg-gradient-to-br from-primary/15 via-card to-card p-6 lg:col-span-3">
        <div className="flex items-start gap-4">
          <Pip mood={done ? "cheer" : "hello"} size={72} className="shrink-0" />
          <div>
            <p className="text-sm font-medium text-muted-foreground">{greeting(firstName)}</p>
            <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">What should we work on today?</h2>
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-4 rounded-xl border border-border bg-card p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-primary">{next.name}</p>
            <p className="mt-1 text-xl font-bold text-foreground">{next.title}</p>
            <p className="mt-1 text-sm text-muted-foreground">{next.reason}</p>
            <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
              <Clock className="size-3.5" /> About {next.minutes} minutes
            </p>
          </div>
          <Link href={next.route} className="flex shrink-0 items-center justify-center gap-2 rounded-full bg-primary-strong px-7 py-3.5 font-semibold text-primary-foreground transition-transform hover:scale-105">
            Start <ArrowRight className="size-4" />
          </Link>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-sm text-muted-foreground">Or try:</span>
          {moduleOrder.filter((id) => id !== next.module).map((id) => (
            <Link key={id} href={MODULES[id].route} className="rounded-full border border-border bg-card px-4 py-1.5 text-sm font-medium text-foreground transition-colors hover:border-primary">
              {MODULES[id].name}
            </Link>
          ))}
        </div>
      </div>

      <div className="flex flex-col items-center justify-center gap-5 rounded-2xl border border-border bg-card p-6">
        <div className="text-center">
          <p className="mb-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">{done ? "Daily goal reached" : "Daily goal"}</p>
          <GoalRing today={xp.today} goal={xp.goal} />
          <p className="mt-2 text-xs text-muted-foreground">{xp.total} XP in total</p>
        </div>
        <WeekStreak streak={streak} week={week} />
      </div>
    </section>
  );
}

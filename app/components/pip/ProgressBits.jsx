"use client";

import { Flame, Snowflake, Check } from "lucide-react";

/** How much of today's XP goal is done. */
export function GoalRing({ today, goal, size = 112 }) {
  const share = Math.min(1, today / goal);
  const radius = 44;
  const length = 2 * Math.PI * radius;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={`${today} of ${goal} XP today`}>
      <svg viewBox="0 0 100 100" className="-rotate-90">
        <circle cx="50" cy="50" r={radius} fill="none" strokeWidth="9" className="stroke-primary/15" />
        <circle
          cx="50" cy="50" r={radius} fill="none" strokeWidth="9" strokeLinecap="round"
          className={share >= 1 ? "stroke-emerald-500" : "stroke-primary"}
          strokeDasharray={length}
          strokeDashoffset={length * (1 - share)}
          style={{ transition: "stroke-dashoffset 0.8s ease" }}
          visibility={share > 0 ? "visible" : "hidden"}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        {share >= 1 ? <Check className="size-7 text-emerald-500" /> : <span className="text-2xl font-bold text-foreground">{today}</span>}
        <span className="text-[11px] text-muted-foreground">of {goal} XP</span>
      </div>
    </div>
  );
}

/** The streak, its freezes and the last seven days. */
export function WeekStreak({ streak, week }) {
  return (
    <div className="w-full max-w-64">
      <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
        <span className="flex items-center gap-1.5 font-bold text-foreground">
          <Flame className={streak.current ? "size-5 text-orange-500" : "size-5 text-muted-foreground"} />
          {streak.current}-day streak
        </span>
        <span className="flex items-center gap-1 text-xs text-muted-foreground" title="A freeze covers one missed day. You earn one for every 5 days in a row, up to 2.">
          <Snowflake className="size-3.5 text-sky-500" />
          {streak.freezes} streak {streak.freezes === 1 ? "freeze" : "freezes"}
        </span>
      </div>
      <ol className="mt-3 grid grid-cols-7 gap-1">
        {week.map((day) => (
          <li key={day.date} className="flex flex-col items-center gap-1">
            <span
              role="img"
              aria-label={`${day.date}: ${day.active ? "practised" : "no practice"}`}
              className={`flex aspect-square w-full max-w-7 items-center justify-center rounded-full border ${
                day.active ? "border-orange-500 bg-orange-500 text-white" : day.today ? "border-primary border-dashed" : "border-border"
              }`}
            >
              {day.active && <Check className="size-3.5" />}
            </span>
            <span className={`text-[11px] ${day.today ? "font-bold text-foreground" : "text-muted-foreground"}`}>{day.label}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

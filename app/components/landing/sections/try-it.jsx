"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, X } from "lucide-react";
import Pip from "@/app/components/pip/Pip";
import { PillSubheading } from "../ui/PillSubheading";

// Fixed examples: visitors can try the feel of each module without an account or any AI calls
const SAMPLES = [
  {
    id: "coach",
    name: "Confidence Coach",
    prompt: "An interviewer says: “Tell me about yourself.” Which opening is strongest?",
    options: [
      "Um, so, I was born in Pune, and then, like, I went to school…",
      "I'm a final-year student who likes turning messy data into clear decisions. Last term I…",
      "Everything is on my CV, so what would you like to know?",
    ],
    answer: 1,
    why: "It starts with who you are now, shows a strength, and leads into proof. In the app you say it out loud and get a score for voice, pace and presence.",
  },
  {
    id: "mentor",
    name: "Social Mentor",
    prompt: "A friend keeps cancelling plans at the last minute. What do you say?",
    options: [
      "“You always do this. Forget it.”",
      "Nothing. It's easier to stop inviting them.",
      "“I was looking forward to seeing you. Is something making these hard to keep?”",
    ],
    answer: 2,
    why: "You say how it affected you and ask before assuming. Your mentor helps you rehearse lines like this and answers back.",
  },
  {
    id: "quiz",
    name: "InQuizzo",
    prompt: "Which planet has the most moons known today?",
    options: ["Jupiter", "Saturn", "Neptune"],
    answer: 1,
    why: "Saturn has well over 100 confirmed moons, more than Jupiter. InQuizzo asks questions like this aloud and listens to your answer.",
  },
  {
    id: "lesson",
    name: "Micro-Learning",
    prompt: "You've just watched a lesson. What helps you remember it best?",
    options: ["Watching it again straight away", "Explaining it in your own words", "Highlighting the transcript"],
    answer: 1,
    why: "Recalling and explaining makes memory stronger than re-reading. That's why each lesson ends with a speaking round.",
  },
];

export default function TryIt() {
  const [tab, setTab] = useState(0);
  const [picks, setPicks] = useState({});
  const sample = SAMPLES[tab];
  const pick = picks[sample.id];
  const answered = pick !== undefined;
  const right = pick === sample.answer;

  return (
    <section id="try" className="scroll-mt-20 bg-muted/30 py-20 dark:bg-background">
      <div className="wrapper">
        <div className="mx-auto mb-10 max-w-2xl text-center">
          <PillSubheading text="Try it now" />
          <h2 className="mb-3 text-3xl font-bold text-foreground md:text-title-lg">One question. No sign-up.</h2>
          <p className="text-muted-foreground">Pick a module and see how practising here feels.</p>
        </div>

        <div className="mx-auto max-w-2xl">
          <div className="mb-4 flex flex-wrap justify-center gap-2" role="tablist" aria-label="Sample modules">
            {SAMPLES.map((item, i) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={i === tab}
                onClick={() => setTab(i)}
                className={`rounded-full border px-4 py-2 text-sm font-medium transition-colors ${i === tab ? "border-primary bg-primary-strong text-primary-foreground" : "border-border bg-card text-foreground hover:border-primary"}`}
              >
                {item.name}
              </button>
            ))}
          </div>

          <div className="rounded-3xl border border-border bg-card p-6 shadow-xl sm:p-8" role="tabpanel">
            <p className="text-lg font-semibold text-foreground">{sample.prompt}</p>
            <div className="mt-5 space-y-3">
              {sample.options.map((option, i) => {
                const isAnswer = answered && i === sample.answer;
                const isWrongPick = answered && i === pick && !right;
                return (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setPicks({ ...picks, [sample.id]: i })}
                    disabled={answered}
                    className={`flex w-full items-center justify-between gap-3 rounded-2xl border p-4 text-left text-foreground transition-colors ${
                      isAnswer ? "border-emerald-500 bg-emerald-500/10" : isWrongPick ? "border-amber-500 bg-amber-500/10" : "border-border enabled:hover:border-primary"
                    }`}
                  >
                    {option}
                    {isAnswer && <Check className="size-5 shrink-0 text-emerald-500" />}
                    {isWrongPick && <X className="size-5 shrink-0 text-amber-500" />}
                  </button>
                );
              })}
            </div>

            <div aria-live="polite">
              {answered && (
                <div className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-start">
                  <Pip key={sample.id} mood={right ? "cheer" : "oops"} size={64} className="shrink-0" />
                  <div>
                    <p className="font-bold text-foreground">{right ? "Nice, that's right!" : "Not quite. Here's why."}</p>
                    <p className="mt-1 text-sm text-muted-foreground">{sample.why}</p>
                    <div className="mt-4 flex flex-wrap items-center gap-4">
                      <Link href="/signup" className="rounded-full bg-primary-strong px-6 py-2.5 text-sm font-semibold text-primary-foreground hover:opacity-90">
                        Get my daily plan
                      </Link>
                      <button type="button" onClick={() => setPicks({ ...picks, [sample.id]: undefined })} className="text-sm font-medium text-muted-foreground hover:text-foreground">
                        Try again
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

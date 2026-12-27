"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, Check } from "lucide-react";
import { toast } from "sonner";
import Pip from "@/app/components/pip/Pip";
import { authFetch } from "@/lib/auth-client";
import { savePreferences } from "@/lib/use-progress";
import { AREAS, CHOICES, GOALS, MENTORS, MODULES, moduleOrder, PACES, STYLES } from "@/lib/personalize";

const STEPS = [
  { key: "goal", options: GOALS, question: "What would you like to get better at?" },
  { key: "area", options: AREAS, question: "Where would you like to feel more confident?" },
  { key: "pace", options: PACES, question: "How much time feels right each day?" },
  { key: "style", options: STYLES, question: "How should I talk to you?" },
  { key: "mentor", options: MENTORS, question: "Who would you like as your Social Mentor?" },
];

export default function Onboarding() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState({});
  const [saving, setSaving] = useState(false);

  // Coming back to change the choices: show what is saved
  useEffect(() => {
    authFetch("/api/preferences")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data) return;
        const saved = Object.entries(data.preferences).filter(([key, value]) => CHOICES[key] && value);
        setAnswers((current) => ({ ...Object.fromEntries(saved), ...current }));
      })
      .catch(() => {});
  }, []);

  const current = STEPS[step];
  const revealing = step === STEPS.length;
  const path = moduleOrder(answers.goal);

  const save = async (route) => {
    setSaving(true);
    try {
      await savePreferences({ ...answers, onboarded: true });
      router.push(route);
    } catch {
      toast.error("Your choices could not be saved. Please try again.");
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-2xl flex-col px-5 py-6">
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => setStep(step - 1)} disabled={step === 0} aria-label="Back" className="text-muted-foreground hover:text-foreground disabled:invisible">
          <ArrowLeft className="size-5" />
        </button>
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-primary/15" role="progressbar" aria-label="Progress" aria-valuemin={0} aria-valuemax={STEPS.length} aria-valuenow={step}>
          <div className="h-full rounded-full bg-primary transition-all duration-500" style={{ width: `${Math.max(6, (step / STEPS.length) * 100)}%` }} />
        </div>
        <button type="button" onClick={() => save("/dashboard")} disabled={saving} className="text-sm font-medium text-muted-foreground hover:text-foreground">
          Skip
        </button>
      </div>

      <AnimatePresence mode="wait">
        <motion.div key={step} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.2 }} className="flex flex-1 flex-col pt-10">
          <div className="flex flex-col items-center text-center">
            <Pip mood={revealing ? "cheer" : answers[current.key] ? "cheer" : "hello"} size={96} />
            <h1 className="mt-4 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              {revealing ? "Here's your starting point" : current.question}
            </h1>
            <p className="mt-2 text-muted-foreground">
              {revealing
                ? `Your first session takes about ${MODULES[path[0]].minutes} minutes.`
                : step === 0 ? "Hi, I'm Pip. Five quick questions and I'll set up your plan." : "You can change this later in Settings."}
            </p>
          </div>

          {revealing ? (
            <ol className="mt-8 space-y-3">
              {path.map((id, i) => (
                <li key={id} className={`rounded-2xl border p-4 ${i === 0 ? "border-primary bg-primary/10" : "border-border bg-card opacity-70"}`}>
                  {i === 0 && <p className="mb-1 text-xs font-bold uppercase tracking-wider text-primary">Start here</p>}
                  <p className="font-semibold text-foreground">{MODULES[id].name}</p>
                  <p className="text-sm text-muted-foreground">{MODULES[id].detail}</p>
                </li>
              ))}
            </ol>
          ) : (
            <div className="mt-8 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label={current.question}>
              {Object.entries(current.options).map(([id, option]) => {
                const chosen = answers[current.key] === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={chosen}
                    onClick={() => setAnswers({ ...answers, [current.key]: id })}
                    className={`rounded-2xl border p-5 text-left transition-all hover:-translate-y-0.5 hover:border-primary ${chosen ? "border-primary bg-primary/10 ring-2 ring-primary/30" : "border-border bg-card"}`}
                  >
                    <span className="flex items-center justify-between gap-2 font-semibold text-foreground">
                      {option.label}
                      {chosen && <Check className="size-5 text-primary" />}
                    </span>
                    <span className="mt-1 block text-sm text-muted-foreground">{option.detail}</span>
                  </button>
                );
              })}
            </div>
          )}

          <div className="mt-auto flex flex-col gap-2 pt-8">
            <button
              type="button"
              disabled={saving || (!revealing && !answers[current.key])}
              onClick={() => (revealing ? save(MODULES[path[0]].route) : setStep(step + 1))}
              className="rounded-full bg-primary-strong py-3.5 font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
            >
              {revealing ? "Start my first session" : "Continue"}
            </button>
            {revealing && (
              <button type="button" disabled={saving} onClick={() => save("/dashboard")} className="py-2 text-sm font-medium text-muted-foreground hover:text-foreground">
                Go to my dashboard instead
              </button>
            )}
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, LayoutGroup, motion } from "framer-motion";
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

// Pip introduces itself once per browser, in under 2 seconds with the move to the question
const INTRO_KEY = "pip-intro-seen";
const INTRO_MS = 1500;
let firstVisit;
const readFirstVisit = () => {
  firstVisit ??= !localStorage.getItem(INTRO_KEY);
  return firstVisit;
};
const never = () => () => {};

/** null until the browser is asked, then whether the introduction is showing, and how to end it. */
function useIntro() {
  const first = useSyncExternalStore(never, readFirstVisit, () => null);
  const [over, setOver] = useState(false);
  const showing = first === null ? null : first && !over;

  useEffect(() => {
    if (!showing) return;
    localStorage.setItem(INTRO_KEY, "1");
    const end = () => {
      firstVisit = false;
      setOver(true);
    };
    const timer = setTimeout(end, INTRO_MS);
    window.addEventListener("keydown", end);
    window.addEventListener("pointerdown", end);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", end);
      window.removeEventListener("pointerdown", end);
    };
  }, [showing]);

  return showing;
}

export default function Onboarding() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState({});
  const [saving, setSaving] = useState(false);
  const [pleased, setPleased] = useState(0); // counts choices, so that each one is answered
  const intro = useIntro();

  useEffect(() => {
    if (!pleased) return;
    const timer = setTimeout(() => setPleased(0), 900);
    return () => clearTimeout(timer);
  }, [pleased]);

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
    <LayoutGroup>
    {intro && (
      // Takes the click that skips it, so that nothing hidden underneath is pressed
      <div className="fixed inset-0 z-50 flex cursor-pointer flex-col items-center justify-center gap-5 px-6 text-center">
        <motion.div layoutId="pip">
          <Pip mood="talk" size={160} />
        </motion.div>
        <p className="max-w-xs rounded-2xl border border-border bg-popover px-5 py-3 font-medium text-popover-foreground shadow-xl">
          Hi, I&apos;m Pip! I&apos;ll be your practice partner.
        </p>
      </div>
    )}
    <div className={`mx-auto flex min-h-screen w-full max-w-2xl flex-col px-5 py-6 transition-opacity duration-300 ${intro === false ? "opacity-100" : "invisible opacity-0"}`}>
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

      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={step} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.2 }} className="flex flex-1 flex-col pt-10">
          <div className="flex items-center gap-4">
            <div className="size-22 shrink-0">
              {intro === false && (
                <motion.div layoutId="pip" className="visible" transition={{ duration: 0.4 }}>
                  <Pip mood={revealing || pleased ? "cheer" : "hello"} size={88} />
                </motion.div>
              )}
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-3xl">
                {revealing ? "Here's your starting point" : current.question}
              </h1>
              <p className="mt-1.5 text-sm text-muted-foreground sm:text-base">
                {revealing
                  ? `Your first session takes about ${MODULES[path[0]].minutes} minutes.`
                  : step === 0 ? "Five quick questions and I'll set up your plan." : "You can change this later in Settings."}
              </p>
            </div>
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
                    onClick={() => {
                      setAnswers({ ...answers, [current.key]: id });
                      setPleased((count) => count + 1);
                    }}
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
    </LayoutGroup>
  );
}

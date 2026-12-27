"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, Minus } from "lucide-react";
import { PillSubheading } from "../../ui/PillSubheading";

// [feature, in Free, in Pro]. There is no payment yet, so Pro is a waitlist and its extras are plans.
const ROWS = [
  ["All four practice modules", true, true],
  ["Daily plan and recommendations", true, true],
  ["XP, streaks and streak freezes", true, true],
  ["Dashboard and reminders", true, true],
  ["Higher daily AI practice limits (planned)", false, true],
  ["Longer progress history and reports (planned)", false, true],
];

const Mark = ({ on }) =>
  on ? <Check className="mx-auto size-5 text-primary" aria-label="Included" /> : <Minus className="mx-auto size-5 text-muted-foreground" aria-label="Not included" />;

export default function PricingSection() {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState("idle"); // idle, sending or done
  const [error, setError] = useState("");

  const join = async (event) => {
    event.preventDefault();
    setStatus("sending");
    setError("");
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "waitlist", name: "Waitlist", email, subject: "Pro waitlist", message: "Please tell me when Pro is ready." }),
      });
      if (!res.ok) throw new Error((await res.json()).message);
      setStatus("done");
    } catch (problem) {
      setError(problem.message || "That didn't work. Please try again.");
      setStatus("idle");
    }
  };

  return (
    <section id="pricing" className="scroll-mt-20 bg-muted/30 py-20 dark:bg-background">
      <div className="wrapper">
        <div className="mx-auto mb-10 max-w-2xl text-center">
          <PillSubheading text="Pricing" />
          <h2 className="mb-3 text-3xl font-bold text-foreground md:text-title-lg">Free today</h2>
          <p className="text-muted-foreground">A Pro plan is coming. Nothing is charged, and no card is asked for.</p>
        </div>

        <div className="mx-auto max-w-3xl overflow-hidden rounded-3xl border border-border bg-card shadow-xl">
          <table className="w-full text-sm sm:text-base">
            <thead>
              <tr className="border-b border-border">
                <th scope="col" className="p-4 text-left font-medium text-muted-foreground sm:px-6">What you get</th>
                <th scope="col" className="w-20 p-4 font-bold text-foreground sm:w-28">Free</th>
                <th scope="col" className="w-20 bg-primary/10 p-4 font-bold text-primary sm:w-28">Pro</th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map(([feature, free, pro]) => (
                <tr key={feature} className="border-b border-border last:border-0">
                  <th scope="row" className="p-4 text-left font-normal text-foreground sm:px-6">{feature}</th>
                  <td className="p-4"><Mark on={free} /></td>
                  <td className="bg-primary/10 p-4"><Mark on={pro} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mx-auto mt-8 flex max-w-3xl flex-col items-center gap-5 text-center">
          <Link href="/signup" className="rounded-full bg-primary-strong px-9 py-3.5 font-semibold text-primary-foreground shadow-lg shadow-primary/30 transition-transform hover:scale-105">
            Start free
          </Link>
          {status === "done" ? (
            <p role="status" className="font-medium text-foreground">You&apos;re on the Pro waitlist. We&apos;ll email you when it&apos;s ready.</p>
          ) : (
            <form onSubmit={join} className="flex w-full max-w-md flex-col gap-2 sm:flex-row">
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                aria-label="Email for the Pro waitlist"
                className="min-w-0 flex-1 rounded-full border border-border bg-card px-5 py-3 text-sm text-foreground focus:border-primary focus:outline-none"
              />
              <button type="submit" disabled={status === "sending"} className="rounded-full border border-primary px-6 py-3 text-sm font-semibold text-foreground hover:bg-primary/10 disabled:opacity-50">
                {status === "sending" ? "Joining…" : "Join Pro waitlist"}
              </button>
            </form>
          )}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </div>
      </div>
    </section>
  );
}

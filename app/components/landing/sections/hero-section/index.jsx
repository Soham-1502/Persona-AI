"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { Subheading } from "./subheading";
import { WordReveal } from "../../ui/WordReveal";
import FloatingLines from "../../ui/FloatingLines";

const fade = (delay) => ({
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.6, delay },
});

export default function HeroSection() {
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true); // eslint-disable-line react-hooks/set-state-in-effect -- the theme is only known in the browser
  }, []);

  const isLight = mounted && resolvedTheme === "light";

  return (
    <section className="relative flex min-h-[92vh] items-center overflow-hidden bg-background pb-20 pt-24 transition-colors duration-300">
      <div className="pointer-events-auto absolute inset-0 z-0 opacity-70">
        <FloatingLines
          linesGradient={["#9067c6", "#8d86c9", "#242038"]}
          animationSpeed={isLight ? 1 : 1.1}
          bendRadius={isLight ? 5 : 7}
          bendStrength={isLight ? -0.5 : 0.5}
          mouseDamping={isLight ? 0.05 : 0.07}
        />
      </div>
      {/* A soft veil, so the text stays readable over the lines */}
      <div className="pointer-events-none absolute inset-0 z-10 bg-[radial-gradient(ellipse_at_center,var(--background)_30%,transparent_75%)]" />

      <div className="wrapper pointer-events-none relative z-20 w-full">
        <div className="mx-auto max-w-3xl text-center">
          <motion.div {...fade(0.1)} className="pointer-events-auto">
            <Subheading text="Your AI speaking and confidence coach" />
          </motion.div>

          <WordReveal
            text="Speak with confidence, a few minutes a day"
            className="mx-auto mb-6 font-serif text-4xl font-bold tracking-tight text-foreground sm:text-6xl sm:leading-[1.08]"
          />

          <motion.p {...fade(0.5)} className="mx-auto max-w-xl text-lg text-muted-foreground sm:text-xl">
            PersonaAI builds a daily plan around your goal: practise interviews, talks and hard conversations,
            and see what to work on next.
          </motion.p>

          <motion.div {...fade(0.7)} className="pointer-events-auto mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link href="/signup" className="w-full rounded-full bg-primary-strong px-9 py-4 text-base font-semibold text-primary-foreground shadow-xl shadow-primary/30 transition-transform hover:scale-105 sm:w-auto">
              Start free
            </Link>
            <a href="#try" className="w-full rounded-full border border-border bg-card/80 px-9 py-4 text-base font-semibold text-foreground transition-colors hover:border-primary sm:w-auto">
              Try a 1-minute sample
            </a>
          </motion.div>

          <motion.ul {...fade(0.9)} className="mt-6 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-muted-foreground">
            {["Free to start", "No card needed", "Camera video stays in your browser"].map((point) => (
              <li key={point} className="flex items-center gap-1.5">
                <Check className="size-4 text-primary" /> {point}
              </li>
            ))}
          </motion.ul>
        </div>
      </div>
    </section>
  );
}

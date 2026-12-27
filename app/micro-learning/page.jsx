"use client";

import Link from "next/link";
import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Flag, GraduationCap, Search, UserRound } from "lucide-react";
import { lookAt } from "@/app/components/pip/alive";
import Pip from "@/app/components/pip/Pip";
import BackButton from "@/app/components/micro-learning/BackButton";
import { authFetch } from "@/lib/auth-client";
import { CATEGORIES, goalPicks, modeOf, SUBJECTS } from "@/lib/skill-catalog";
import { departWith } from "./journey/flight";
import flightStyles from "./journey/flight.module.css";
import Planet from "./journey/Planet";
import Sky from "./journey/Sky";
import styles from "./galaxy.module.css";

const PERSONALITY = CATEGORIES.filter((category) => category.group === "personality");

// Where each planet stands, in percent: on wide screens two rings around Pip, on narrower ones a frame
const WIDE = [[30, 27], [70, 27], [20, 61], [80, 61], [50, 11], [89, 34], [73, 85], [27, 85], [11, 34]];
const NARROW = [[17, 8], [50, 6], [83, 8], [17, 35], [83, 35], [17, 63], [83, 63], [30, 89], [70, 89]];

// A constellation's planets, by how many it has
const SHAPES = {
  1: [[50, 50]],
  2: [[28, 38], [72, 66]],
  3: [[22, 30], [72, 34], [46, 76]],
  4: [[22, 24], [72, 18], [34, 72], [80, 66]],
  5: [[18, 22], [52, 14], [83, 32], [28, 72], [68, 74]],
  6: [[18, 22], [50, 14], [82, 24], [20, 70], [52, 78], [82, 66]],
};

const ROW = 108; // height of one planet on a phone
const sway = (i) => Math.round(30 + 30 * Math.sin(i * 0.9));
const glowStep = (lessons) => (lessons >= 15 ? 3 : lessons >= 5 ? 2 : lessons >= 1 ? 1 : 0);
const hrefOf = (category) => `/micro-learning/category/${category.slug}${modeOf(category) === "academic" ? "?mode=academic" : ""}`;
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** The dotted line the planets stand on, on phones. */
function Trail({ count }) {
  const points = Array.from({ length: count }, (_, i) => [sway(i) + 34, i * ROW + ROW / 2]);
  const path = points.map(([x, y], i) => (i ? `C ${points[i - 1][0]} ${y - ROW / 2} ${x} ${y - ROW / 2} ${x} ${y}` : `M ${x} ${y}`)).join(" ");
  return (
    <svg className={styles.trail} width="130" height={count * ROW} aria-hidden="true">
      <path d={path} />
    </svg>
  );
}

function PlanetLink({ category, index, place, narrow, progress, flag, goal, faded, onPoint, onGo }) {
  const done = progress?.done ?? 0;
  const facts = `${plural(category.playlists.length, "guide")} · ${plural(done, "lesson")} done`;
  const [x, y] = place;

  return (
    <li
      className={styles.spot}
      style={{ "--x": `${x}%`, "--y": `${y}%`, "--nx": `${(narrow ?? place)[0]}%`, "--ny": `${(narrow ?? place)[1]}%`, "--sway": `${sway(index)}px`, "--colour": category.colour }}
      data-faded={faded || undefined}
    >
      <Link
        href={hrefOf(category)}
        className={styles.planetLink}
        data-glow={glowStep(progress?.watched ?? 0)}
        data-goal={goal || undefined}
        data-slug={category.slug}
        draggable={false}
        onClick={(event) => onGo(event, category)}
        onPointerEnter={(event) => onPoint(event.currentTarget)}
        onFocus={(event) => onPoint(event.currentTarget)}
      >
        <span className={styles.orb}>
          <Planet colour={category.colour} look={category.look} Icon={category.icon} />
          {flag && <Flag className={styles.flag} fill="currentColor" aria-hidden="true" />}
        </span>
        <span className={styles.label}>
          <span className={styles.name}>{category.name}</span>
          {goal && <span className={styles.goal}>Good for your goal</span>}
          <span className={styles.facts}>{facts}</span>
          {flag && <span className="sr-only">Your last lesson was here.</span>}
        </span>
        <span className={styles.card} data-below={y < 55 || undefined} data-side={x < 25 ? "left" : x > 75 ? "right" : undefined} aria-hidden="true">
          <span>{category.text}</span>
          <strong>{facts}</strong>
        </span>
      </Link>
    </li>
  );
}

function Guide({ current }) {
  return (
    <div className={styles.guide}>
      <p className={styles.say}>{current ? "Shall we finish your lesson?" : "Welcome! Which planet shall we visit?"}</p>
      <div className={styles.float}>
        <Pip size={96} />
      </div>
      {current && (
        <Link href={current.href} className={styles.resume} title={current.title}>
          Continue
          {current.title && <span className="sr-only">: {current.title}</span>}
        </Link>
      )}
    </div>
  );
}

function Galaxy() {
  const router = useRouter();
  const mode = useSearchParams().get("mode") === "academic" ? "academic" : "personality";
  const still = useReducedMotion();
  const [query, setQuery] = useState("");
  const [journey, setJourney] = useState(null);
  const [picks, setPicks] = useState([]);
  const [flight, setFlight] = useState(null);
  const sky = useRef(null);
  const drag = useRef(null);

  useEffect(() => {
    const read = (url) => authFetch(url).then((res) => (res.ok ? res.json() : null)).catch(() => null);
    read("/api/micro-learning/journey").then(setJourney);
    read("/api/preferences").then((data) => setPicks(goalPicks(data?.preferences.goal, data?.preferences.area)));
  }, []);

  const words = query.trim().toLowerCase();
  const matches = words ? CATEGORIES.filter((c) => `${c.name} ${c.text} ${SUBJECTS[c.group] ?? ""}`.toLowerCase().includes(words)) : [];
  const found = new Set(matches.map((c) => c.slug));

  const point = (link) => {
    const box = link.getBoundingClientRect();
    lookAt(box.left + box.width / 2, box.top + 36);
  };

  const fly = (event, category) => {
    // A drag is not a click, and a new tab needs no flight
    if (drag.current?.moved) return event.preventDefault();
    if (still || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const box = event.currentTarget.querySelector(`.${styles.orb}`).getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    const reach = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y)) / 20 + 1;
    departWith(category.colour);
    setFlight({ x, y, reach, category });
  };

  // On large screens the sky can be pulled a little. Every planet is visible without it.
  const pull = {
    onPointerDown: (event) => {
      if (event.pointerType !== "mouse" || event.button !== 0 || window.innerWidth < 1100 || still) return;
      drag.current = { x: event.clientX, y: event.clientY, moved: false };
    },
    onPointerMove: (event) => {
      const start = drag.current;
      if (!start || !(event.buttons & 1)) return;
      const x = event.clientX - start.x;
      const y = event.clientY - start.y;
      if (Math.hypot(x, y) < 6 && !start.moved) return;
      start.moved = true;
      const soft = (value) => Math.max(-48, Math.min(48, value * 0.35));
      sky.current.style.transform = `translate3d(${soft(x)}px, ${soft(y)}px, 0)`;
    },
    onPointerUp: () => {
      if (sky.current) sky.current.style.transform = "";
      // Kept until the click that follows has been refused
      setTimeout(() => (drag.current = null));
    },
  };

  const planet = (category, index, place, narrow) => (
    <PlanetLink
      key={category.slug}
      category={category}
      index={index}
      place={place}
      narrow={narrow}
      progress={journey?.categories[category.slug]}
      flag={journey?.lastCategory === category.slug}
      goal={picks.includes(category.slug)}
      faded={Boolean(words) && !found.has(category.slug)}
      onPoint={point}
      onGo={fly}
    />
  );

  const choose = (next) => router.replace(next === "academic" ? "/micro-learning?mode=academic" : "/micro-learning", { scroll: false });
  const turn = mode === "academic" ? 1 : -1;
  const current = journey?.current;

  return (
    <div className={styles.page}>
      <Sky />
      <BackButton target="/" />

      <div className={styles.top}>
        <h1 className={styles.title}>{mode === "academic" ? "Study galaxy" : "Skill galaxy"}</h1>
        <div className={styles.switch} role="group" aria-label="Galaxy">
          {[["personality", "Personality", UserRound], ["academic", "Academics", GraduationCap]].map(([value, label, Icon]) => (
            <button key={value} type="button" aria-pressed={mode === value} onClick={() => choose(value)}>
              <Icon size={16} aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
        <form
          role="search"
          className={styles.search}
          onSubmit={(event) => {
            event.preventDefault();
            if (matches[0]) router.push(hrefOf(matches[0]));
          }}
        >
          <Search size={16} aria-hidden="true" />
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search planets" aria-label="Search planets" />
          {words && (
            <div className={styles.results}>
              <p role="status" className="sr-only">
                {matches.length ? `${plural(matches.length, "planet")} found` : "No planet matches"}
              </p>
              {matches.length ? (
                <ul>
                  {matches.map((category) => (
                    <li key={category.slug}>
                      <Link href={hrefOf(category)}>
                        <span className={styles.dot} style={{ background: category.colour }} aria-hidden="true" />
                        {category.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p aria-hidden="true">No planet matches</p>
              )}
            </div>
          )}
        </form>
      </div>

      <div className={styles.view} {...pull}>
        <div ref={sky} className={styles.pulled}>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={mode}
              initial={still ? { opacity: 0 } : { opacity: 0, rotate: turn * 7, scale: 0.94 }}
              animate={{ opacity: 1, rotate: 0, scale: 1 }}
              exit={still ? { opacity: 0 } : { opacity: 0, rotate: turn * -7, scale: 0.94 }}
              transition={{ duration: still ? 0.15 : 0.28 }}
            >
              {mode === "personality" ? (
                <div className={styles.rings}>
                  <svg className={styles.orbits} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                    <ellipse cx="50" cy="50" rx="30" ry="25" />
                    <ellipse cx="50" cy="50" rx="41" ry="39" />
                  </svg>
                  <Guide current={current} />
                  <Trail count={PERSONALITY.length} />
                  <ul className={styles.planets}>{PERSONALITY.map((category, i) => planet(category, i, WIDE[i], NARROW[i]))}</ul>
                </div>
              ) : (
                <div className={styles.study}>
                  <Guide current={current} />
                  <div className={styles.constellations}>
                    {Object.entries(SUBJECTS).map(([group, subject]) => {
                      const own = CATEGORIES.filter((category) => category.group === group);
                      const shape = SHAPES[own.length];
                      return (
                        <section key={group} className={styles.constellation} aria-labelledby={`subject-${group}`}>
                          <h2 id={`subject-${group}`}>{subject}</h2>
                          <div className={styles.field}>
                            <svg className={styles.lines} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                              <polyline points={shape.map((point) => point.join(",")).join(" ")} />
                            </svg>
                            <Trail count={own.length} />
                            <ul className={styles.planets}>{own.map((category, i) => planet(category, i, shape[i]))}</ul>
                          </div>
                        </section>
                      );
                    })}
                  </div>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>

      {flight && (
        <div
          className={flightStyles.flight}
          style={{ left: flight.x, top: flight.y, background: flight.category.colour, "--reach": flight.reach }}
          onAnimationEnd={() => router.push(hrefOf(flight.category))}
          aria-hidden="true"
        />
      )}
    </div>
  );
}

export default function MicroLearningPage() {
  return (
    <Suspense fallback={null}>
      <Galaxy />
    </Suspense>
  );
}

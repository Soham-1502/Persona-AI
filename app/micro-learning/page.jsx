"use client";

import Link from "next/link";
import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { setVoice } from "@/app/components/micro-learning/voice";
import { authFetch } from "@/lib/auth-client";
import { CATEGORIES, categoryBySlug, goalPicks, modeOf, SUBJECT_TEXTS, SUBJECT_VOICES, SUBJECTS } from "@/lib/skill-catalog";
import styles from "./start.module.css";

const PERSONALITY = CATEGORIES.filter((category) => category.group === "personality");
const inSubject = (group) => CATEGORIES.filter((category) => category.group === group);
const hrefOf = (category) => `/micro-learning/category/${category.slug}${modeOf(category) === "academic" ? "?mode=academic" : ""}`;
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** How much of a skill's courses were started, as a line under its word. */
function Share({ category, journey }) {
  const started = category.playlists.filter((id) => journey?.playlists[id]).length;
  if (!started) return null;
  return (
    <span className={styles.share} style={{ transform: `scaleX(${started / category.playlists.length})` }}>
      <span className="sr-only">{started} of {category.playlists.length} courses started</span>
    </span>
  );
}

function Start() {
  const router = useRouter();
  const mode = useSearchParams().get("mode") === "academic" ? "academic" : "personality";
  const [query, setQuery] = useState("");
  const [journey, setJourney] = useState(null);
  const [fits, setFits] = useState([]);
  const [pointed, setPointed] = useState({}); // what the user last pointed at
  const [leaving, setLeaving] = useState(null);
  const words = useRef(null);

  useEffect(() => {
    const read = (url) => authFetch(url).then((res) => (res.ok ? res.json() : null)).catch(() => null);
    read("/api/micro-learning/journey").then(setJourney);
    read("/api/preferences").then((data) => setFits(goalPicks(data?.preferences.goal, data?.preferences.area)));
  }, []);

  // Before anything is pointed at: the last one used, otherwise one that fits the user's goal
  const usual = (list) => list.find((c) => c.slug === journey?.lastCategory) ?? list.find((c) => fits.includes(c.slug)) ?? list[0];
  const search = query.trim().toLowerCase();
  const found = search
    ? CATEGORIES.filter((c) => `${c.name} ${c.text} ${SUBJECTS[c.group] ?? ""}`.toLowerCase().includes(search))
    : [];
  const subjectStart = usual(CATEGORIES.filter((c) => c.group !== "personality")).group;
  const subject = pointed.subject ?? subjectStart;
  const academic = mode === "academic" && !search;
  const list = search ? found : academic ? inSubject(subject) : PERSONALITY;
  const active = list.find((c) => c.slug === pointed.slug) ?? (list.length ? usual(list) : null);
  const fitting = active && !journey?.lastCategory && fits.includes(active.slug);

  // A subject has one voice, so pointing at it or at one of its categories sounds the same
  const voice = active?.voice ?? SUBJECT_VOICES[subject];
  useEffect(() => setVoice(voice), [voice]);

  // On phones the word nearest the middle of the screen is the active one
  useEffect(() => {
    let frame = 0;
    const choose = () => {
      frame = 0;
      if (window.innerWidth >= 768) return;
      const middle = window.innerHeight / 2;
      let best = null;
      let distance = Infinity;
      for (const element of words.current?.querySelectorAll("[data-key]") ?? []) {
        const box = element.getBoundingClientRect();
        const away = Math.abs(box.top + box.height / 2 - middle);
        if (away < distance) [best, distance] = [element.dataset, away];
      }
      if (best) setPointed(best.kind === "subject" ? { subject: best.key } : { slug: best.key });
    };
    const onScroll = () => (frame ||= requestAnimationFrame(choose));
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    return () => {
      window.removeEventListener("scroll", onScroll, { capture: true });
      cancelAnimationFrame(frame);
    };
  }, []);

  const point = (next) => !leaving && setPointed(next);

  const open = (event, category) => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (still || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const word = words.current?.querySelector(`[data-word="${category.slug}"]`);
    if (!word) return;
    event.preventDefault();
    const from = word.getBoundingClientRect();
    const page = words.current.closest(`.${styles.page}`).getBoundingClientRect();
    setLeaving({
      slug: category.slug,
      href: hrefOf(category),
      x: page.left + Math.min(56, Math.max(20, window.innerWidth * 0.04)) - from.left,
      y: 128 - from.top,
      scale: Math.min(64, Math.max(40, window.innerWidth * 0.05)) / parseFloat(getComputedStyle(word).fontSize),
    });
  };

  useEffect(() => {
    if (!leaving) return;
    const arrive = setTimeout(() => router.push(leaving.href), 450);
    return () => clearTimeout(arrive);
  }, [leaving, router]);

  const skillWord = (category) => (
    <Link
      href={hrefOf(category)}
      className={styles.word}
      data-word={category.slug}
      data-active={active?.slug === category.slug || undefined}
      data-leaving={leaving?.slug === category.slug || undefined}
      onPointerEnter={() => point({ slug: category.slug })}
      onFocus={() => point({ slug: category.slug })}
      onClick={(event) => open(event, category)}
    >
      {category.name}
      <Share category={category} journey={journey} />
    </Link>
  );

  const choose = (next) => {
    setPointed({});
    setQuery("");
    router.replace(next === "academic" ? "/micro-learning?mode=academic" : "/micro-learning", { scroll: false });
  };
  const current = journey?.current;
  const done = active ? (journey?.categories[active.slug]?.done ?? 0) : 0;

  return (
    <div
      className={`${styles.page} ${leaving ? styles.leaving : ""}`}
      style={leaving ? { "--to-x": `${leaving.x}px`, "--to-y": `${leaving.y}px`, "--to-scale": leaving.scale } : undefined}
    >
      <div className={styles.top}>
        <h1 className={styles.heading}>What do you want to master?</h1>
        <div className={styles.switch} role="group" aria-label="Kind of skill">
          {[["personality", "Personality"], ["academic", "Academics"]].map(([value, label]) => (
            <button key={value} type="button" aria-pressed={mode === value} onClick={() => choose(value)}>
              {label}
            </button>
          ))}
        </div>
        <form
          role="search"
          className={styles.search}
          onSubmit={(event) => {
            event.preventDefault();
            if (found[0]) router.push(hrefOf(found[0]));
          }}
        >
          <Search size={15} aria-hidden="true" />
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search skills" aria-label="Search skills" />
        </form>
      </div>

      <div className={styles.stage}>
        <div ref={words} className={styles.column}>
          <p role="status" className="sr-only">{search ? (found.length ? `${plural(found.length, "skill")} found` : "No skill found") : ""}</p>
          {search && !found.length ? (
            <p className={styles.none}>No skill found for “{query.trim()}”.</p>
          ) : (
            <ul className={`${styles.words} ${search ? styles.found : ""}`}>
              {academic
                ? Object.entries(SUBJECTS).map(([group, name]) => (
                    <li key={group} className={styles.item} data-active={subject === group || undefined}>
                      <button
                        type="button"
                        className={styles.word}
                        data-key={group}
                        data-kind="subject"
                        data-active={subject === group || undefined}
                        aria-expanded={subject === group}
                        onPointerEnter={() => point({ subject: group })}
                        onFocus={() => point({ subject: group })}
                        onClick={() => point({ subject: group })}
                      >
                        {name}
                      </button>
                      <p className={styles.under}>{SUBJECT_TEXTS[group]}</p>
                      <ul className={styles.links} data-subject={group} hidden={subject !== group}>
                        {inSubject(group).map((category) => (
                          <li key={category.slug}>
                            <Link
                              href={hrefOf(category)}
                              data-word={category.slug}
                              data-active={active?.slug === category.slug || undefined}
                              data-leaving={leaving?.slug === category.slug || undefined}
                              onPointerEnter={() => point({ subject: group, slug: category.slug })}
                              onFocus={() => point({ subject: group, slug: category.slug })}
                            >
                              {category.name}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </li>
                  ))
                : list.map((category) => (
                    <li key={category.slug} className={styles.item} data-key={category.slug} data-active={active?.slug === category.slug || undefined}>
                      {skillWord(category)}
                      {search && <span className={styles.subject}>{SUBJECTS[category.group] ?? "Personality"}</span>}
                      {!search && <p className={styles.under}>{category.text}</p>}
                    </li>
                  ))}
            </ul>
          )}
        </div>

        {active && (
          <div className={styles.details} key={active.slug}>
            {fitting && <p className={styles.fit}>Good for your goal</p>}
            <p className={styles.text}>{active.text}</p>
            <p className={styles.facts}>
              {plural(active.playlists.length, "course")}
              {journey && ` · ${plural(done, "lesson")} done`}
            </p>
            <Link href={hrefOf(active)} className={styles.button} onClick={(event) => open(event, active)}>
              Open<span className="sr-only"> {active.name}</span>
            </Link>
          </div>
        )}
      </div>

      {current && (
        <div className={styles.resume}>
          <p>Continue: {current.title || "your lesson"}</p>
          <Link href={current.href} className={styles.button}>Continue</Link>
        </div>
      )}
    </div>
  );
}

export default function MicroLearningPage() {
  return (
    <Suspense fallback={null}>
      <Start />
    </Suspense>
  );
}

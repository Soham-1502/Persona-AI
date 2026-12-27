// The onboarding choices and what they change. Safe to import in the browser and on the server.

export const GOALS = {
  interviews: { label: "Do well in interviews", detail: "Answer clearly under pressure", module: "confidenceCoach" },
  speaking: { label: "Speak up with confidence", detail: "Presentations, meetings, class", module: "confidenceCoach" },
  social: { label: "Handle social situations", detail: "Small talk, conflict, networking", module: "socialMentor" },
  learning: { label: "Learn and remember more", detail: "Quizzes and short lessons", module: "inQuizzo" },
};

export const AREAS = {
  voice: { label: "My voice and pace", detail: "Sounding steady, fewer fillers" },
  presence: { label: "Eye contact and posture", detail: "Looking as confident as I want to feel" },
  words: { label: "Finding the right words", detail: "What to say, and how to say it" },
  knowledge: { label: "Knowing my subject", detail: "Answering without freezing" },
};

/** `goal` is the XP to earn in a day. */
export const PACES = {
  casual: { label: "Light", detail: "About 5 minutes a day", goal: 30 },
  regular: { label: "Regular", detail: "About 10 minutes a day", goal: 60 },
  serious: { label: "Serious", detail: "About 20 minutes a day", goal: 120 },
};

export const STYLES = {
  gentle: { label: "Gentle", detail: "Encouraging and patient" },
  direct: { label: "Direct", detail: "Short and to the point" },
  playful: { label: "Playful", detail: "Light, with some humour" },
};

export const MENTORS = {
  male: { label: "Male mentor", detail: "Deeper voice" },
  female: { label: "Female mentor", detail: "Higher voice" },
};

export const CHOICES = { goal: GOALS, area: AREAS, pace: PACES, style: STYLES, mentor: MENTORS };

export const DEFAULT_PACE = "regular";

export const MODULES = {
  confidenceCoach: {
    name: "Confidence Coach",
    route: "/confidence-coach",
    title: "Answer one question out loud",
    detail: "Get a score for your voice, pace and presence.",
    minutes: 4,
  },
  socialMentor: {
    name: "Social Mentor",
    route: "/social-mentor",
    title: "Rehearse a real conversation",
    detail: "Talk a situation through with your mentor.",
    minutes: 5,
  },
  inQuizzo: {
    name: "InQuizzo",
    route: "/inquizzo",
    title: "Take a quick voice quiz",
    detail: "Ten questions, answered out loud.",
    minutes: 5,
  },
  microLearning: {
    name: "Micro-Learning",
    route: "/micro-learning",
    title: "Learn one short lesson",
    detail: "Watch, answer, then explain it back.",
    minutes: 8,
  },
};

const ORDER = {
  interviews: ["confidenceCoach", "socialMentor", "inQuizzo", "microLearning"],
  speaking: ["confidenceCoach", "microLearning", "socialMentor", "inQuizzo"],
  social: ["socialMentor", "confidenceCoach", "microLearning", "inQuizzo"],
  learning: ["inQuizzo", "microLearning", "confidenceCoach", "socialMentor"],
};

/** The modules, most useful for this goal first. */
export function moduleOrder(goal) {
  return ORDER[goal] ?? Object.keys(MODULES);
}

/**
 * The one thing to suggest now. Unfinished work comes first, then the module for the goal
 * that has not been used today, then the one used least this week.
 */
export function recommend({ goal, unfinished = null, today = {}, week = {} }) {
  if (unfinished) {
    return { ...MODULES[unfinished.module], module: unfinished.module, title: "Finish what you started", route: unfinished.route, reason: unfinished.label };
  }
  const order = moduleOrder(goal);
  const fresh = order.filter((id) => !today[id]);
  const first = order[0];
  const pick = fresh.includes(first)
    ? first
    : [...(fresh.length ? fresh : order)].sort((a, b) => (week[a] || 0) - (week[b] || 0))[0];

  let reason = GOALS[goal] ? `Picked for your goal: ${GOALS[goal].label.toLowerCase()}.` : "A good place to start.";
  if (pick !== first) reason = week[pick] ? "A change keeps your skills balanced." : "You haven't tried this one this week.";

  return { ...MODULES[pick], module: pick, reason };
}

const CHEERS = {
  gentle: { right: "Nice work, that's right.", close: "Not quite yet. That's how learning happens." },
  direct: { right: "Correct.", close: "Not correct. Check the answer." },
  playful: { right: "Boom, nailed it!", close: "Ooh, so close. Next one's yours." },
};

export function cheer(style, correct) {
  return (CHEERS[style] ?? CHEERS.gentle)[correct ? "right" : "close"];
}

/** A line about how the mentor should speak, for the AI's instructions. */
export function mentorTone(style) {
  return {
    gentle: "The user prefers a gentle, patient and encouraging tone.",
    direct: "The user prefers direct, concise advice with little small talk.",
    playful: "The user prefers a light, playful tone with a little humour.",
  }[style] ?? "";
}

export const COACH_SCENARIOS = {
  interviews: "Job Interview",
  speaking: "Presentation",
  social: "Networking",
  learning: "Impromptu Pitch",
};

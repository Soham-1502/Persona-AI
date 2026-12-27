// Every Micro-Learning category, once. Safe to import in the browser and on the server.
import {
  Atom, BarChart3, Bot, BrainCircuit, Building2, ClipboardList, Coins, Cpu, Crown, Dna, Flame, FlaskConical,
  Globe, Heart, Hourglass, Infinity as InfinityIcon, Landmark, Lightbulb, Lock, Megaphone, MessageCircle, Microscope,
  Monitor, Music, Palette, PenTool, Rocket, Ruler, Scroll, ShieldCheck, Sigma, Smartphone, Sparkles,
  UserRound, Users, Zap,
} from "lucide-react";
import { ACADEMIC_PLAYLIST_MAP, CATEGORY_MAP } from "./data.js";

export const SUBJECTS = {
  technology: "Technology & Engineering",
  mathematics: "Mathematics & Logic",
  science: "Science & Nature",
  business: "Business & Leadership",
  humanities: "Humanities & Social Sciences",
  arts: "Arts & Languages",
};

const list = (slug) => (CATEGORY_MAP[slug] ?? ACADEMIC_PLAYLIST_MAP[slug] ?? "").split(",").map((id) => id.trim()).filter(Boolean);

// A voice is how the lines move: amp (height), freq (how close the waves are), speed, sharp,
// spread (how far apart the lines are), lag (from line to line), and a few shapes.
const voice = (amp, freq, speed, spread, lag, more) => ({ amp, freq, speed, spread, lag, ...more });

const VOICES = {
  communication: voice(0.11, 13, 1, 0.14, 0.17),
  posture: voice(0.004, 3, 0.3, 0.34, 0, { hump: 0.21 }),
  confidence: voice(0.13, 12, 0.8, 0.12, 0.2, { ramp: 1 }),
  charisma: voice(0.19, 4.5, 0.55, 0.36, 0.2, { fan: 1 }),
  "emotional-intelligence": voice(0.05, 9, 0.7, 0.13, 0.22, { split: 1 }),
  motivation: voice(0.075, 21, 2.2, 0.15, 0.25, { rise: 0.45, sharp: 0.2, ramp: 0.3 }),
  resilience: voice(0.006, 9, 0.8, 0.09, 0.1, { hit: 0.22 }),
  "self-discipline": voice(0.028, 44, 0.9, 0.34, 0),
  leadership: voice(0.17, 7.5, 0.6, 0.24, 0, { lead: 1 }),
  // One voice for each academic subject
  technology: voice(0.07, 26, 0.9, 0.22, 0.5, { sharp: 0.9 }),
  mathematics: voice(0.15, 10, 0.5, 0.01, 0.63),
  science: voice(0.13, 26, 0.8, 0.05, 0.25, { beat: 1 }),
  business: voice(0.07, 11, 0.7, 0.18, 0.3, { rise: 0.36, sharp: 0.55 }),
  humanities: voice(0.17, 3.2, 0.3, 0.2, 0.36),
  arts: voice(0.12, 7, 0.6, 0.2, 0.95, { fan: 0.5 }),
};

export const SUBJECT_TEXTS = {
  technology: "Code, security, machines and circuits.",
  mathematics: "Numbers, chance and logic.",
  science: "Matter, life and our environment.",
  business: "Money, markets and getting things done.",
  humanities: "People, the past and ideas.",
  arts: "Design, buildings and music.",
};

export const SUBJECT_VOICES = Object.fromEntries(Object.keys(SUBJECTS).map((group) => [group, VOICES[group]]));

// [slug, name, short text, icon]
const make = (group, rows) =>
  rows.map(([slug, name, text, icon]) => ({ slug, name, text, icon, group, voice: VOICES[group] ?? VOICES[slug], playlists: list(slug) }));

const EVERY = [
  ...make("personality", [
    ["communication", "Communication", "Speak clearly, listen well and tell good stories.", MessageCircle],
    ["posture", "Posture & Presence", "Body language, stance and eye contact.", UserRound],
    ["confidence", "Confidence & Self-Belief", "Beat self-doubt and trust yourself.", BrainCircuit],
    ["charisma", "Charisma & Magnetism", "Warmth, likability and easy connection.", Sparkles],
    ["emotional-intelligence", "Emotional Intelligence", "Understand your feelings and other people's.", Heart],
    ["motivation", "Motivation & Mindset", "Find your drive and keep a growth mindset.", Flame],
    ["resilience", "Resilience & Mental Toughness", "Handle stress and bounce back.", ShieldCheck],
    ["self-discipline", "Self-Discipline & Habits", "Build routines that last.", Hourglass],
    ["leadership", "Leadership & Influence", "Guide people and earn their trust.", Crown],
  ]),
  ...make("technology", [
    ["software-development", "Software Development", "Coding, web, apps and DevOps.", Monitor],
    ["cybersecurity", "Cybersecurity", "Keep systems and data safe.", Lock],
    ["robotics", "Robotics", "Automation, drones and machines.", Bot],
    ["ai", "AI & Machine Learning", "Neural networks and data science.", Cpu],
    ["electronics", "Electronics", "Circuits and embedded systems.", Zap],
  ]),
  ...make("mathematics", [
    ["algebra", "Algebra", "Equations and functions.", Ruler],
    ["statistics", "Statistics & Probability", "Data, chance and inference.", BarChart3],
    ["calculus", "Calculus", "Limits, derivatives and integrals.", Sigma],
    ["discrete-math", "Discrete Mathematics", "Logic, sets and graphs.", InfinityIcon],
  ]),
  ...make("science", [
    ["physics", "Physics", "Matter, energy, space and time.", Atom],
    ["chemistry", "Chemistry", "Reactions, elements and molecules.", FlaskConical],
    ["biology", "Biology", "Life, genes and cells.", Dna],
    ["environment", "Environment", "Climate, rocks and oceans.", Globe],
  ]),
  ...make("business", [
    ["marketing", "Marketing", "Brands, ads and sales.", Megaphone],
    ["finance", "Finance & Investing", "Money, stocks and saving.", Coins],
    ["entrepreneurship", "Entrepreneurship", "Start and grow a business.", Rocket],
    ["project-management", "Project Management", "Plan work and finish it.", ClipboardList],
  ]),
  ...make("humanities", [
    ["history", "History", "People, events and turning points.", Scroll],
    ["psychology", "Psychology", "Why people think and act as they do.", Microscope],
    ["sociology", "Sociology", "Groups and society.", Users],
    ["philosophy", "Philosophy", "Ethics, truth and meaning.", Lightbulb],
  ]),
  ...make("arts", [
    ["graphic-design", "Graphic Design", "Colour, type and layout.", Palette],
    ["ui-ux", "UI/UX Design", "Screens that are easy to use.", PenTool],
    ["architecture", "Architecture", "Buildings and the spaces between.", Building2],
    ["language", "Language Learning", "Speaking, grammar and fluency.", Smartphone],
    ["economics", "Economics", "Markets and policy.", Landmark],
    ["music", "Music Theory", "Rhythm, melody and composition.", Music],
  ]),
];

/** The categories that are shown: those with at least one playlist. */
export const CATEGORIES = EVERY.filter((category) => category.playlists.length);

const bySlug = new Map(CATEGORIES.map((category) => [category.slug, category]));
const known = new Set(CATEGORIES.flatMap((category) => category.playlists));

export const categoryBySlug = (slug) => bySlug.get(slug) ?? null;
export const isCatalogPlaylist = (id) => known.has(id);

/** The category a playlist is in. `prefer` picks one when it is in two. */
export function categoryOfPlaylist(id, prefer) {
  if (bySlug.get(prefer)?.playlists.includes(id)) return bySlug.get(prefer);
  return CATEGORIES.find((category) => category.playlists.includes(id)) ?? null;
}

export const modeOf = (category) => (category?.group === "personality" ? "personality" : "academic");

// Up to two skills that fit what the user chose in the setup: one for the area, one for the goal
const AREA_SKILLS = { voice: "communication", presence: "posture", words: "charisma", knowledge: "self-discipline" };
const GOAL_SKILLS = {
  interviews: ["confidence", "communication"],
  speaking: ["communication", "confidence"],
  social: ["emotional-intelligence", "charisma"],
  learning: ["self-discipline", "motivation"],
};

export function goalPicks(goal, area) {
  const picks = [AREA_SKILLS[area], ...(GOAL_SKILLS[goal] ?? [])].filter(Boolean);
  return [...new Set(picks)].slice(0, 2);
}

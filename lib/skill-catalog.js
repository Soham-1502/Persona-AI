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

// [slug, name, short text, icon, colour, look]. `look` says which shapes the planet is made of.
const make = (group, rows) =>
  rows.map(([slug, name, text, icon, colour, look]) => ({ slug, name, text, icon, group, colour, look, playlists: list(slug) }));

const EVERY = [
  ...make("personality", [
    ["communication", "Communication", "Speak clearly, listen well and tell good stories.", MessageCircle, "#8b6cf0", "ring"],
    ["posture", "Posture & Presence", "Body language, stance and eye contact.", UserRound, "#3fb6c8", "moon"],
    ["confidence", "Confidence & Self-Belief", "Beat self-doubt and trust yourself.", BrainCircuit, "#f08a4b", "bands"],
    ["charisma", "Charisma & Magnetism", "Warmth, likability and easy connection.", Sparkles, "#e46aa8", "clouds"],
    ["emotional-intelligence", "Emotional Intelligence", "Understand your feelings and other people's.", Heart, "#e2556f", "craters"],
    ["motivation", "Motivation & Mindset", "Find your drive and keep a growth mindset.", Flame, "#e9a23b", "clouds"],
    ["resilience", "Resilience & Mental Toughness", "Handle stress and bounce back.", ShieldCheck, "#4fae7c", "craters"],
    ["self-discipline", "Self-Discipline & Habits", "Build routines that last.", Hourglass, "#5b86e5", "ring"],
    ["leadership", "Leadership & Influence", "Guide people and earn their trust.", Crown, "#c9a227", "moon"],
  ]),
  ...make("technology", [
    ["software-development", "Software Development", "Coding, web, apps and DevOps.", Monitor, "#5b86e5", "bands"],
    ["cybersecurity", "Cybersecurity", "Keep systems and data safe.", Lock, "#4fae7c", "ring"],
    ["robotics", "Robotics", "Automation, drones and machines.", Bot, "#8a93a8", "craters"],
    ["ai", "AI & Machine Learning", "Neural networks and data science.", Cpu, "#8b6cf0", "moon"],
    ["electronics", "Electronics", "Circuits and embedded systems.", Zap, "#e9a23b", "clouds"],
  ]),
  ...make("mathematics", [
    ["algebra", "Algebra", "Equations and functions.", Ruler, "#3fb6c8", "craters"],
    ["statistics", "Statistics & Probability", "Data, chance and inference.", BarChart3, "#e46aa8", "bands"],
    ["calculus", "Calculus", "Limits, derivatives and integrals.", Sigma, "#8b6cf0", "ring"],
    ["discrete-math", "Discrete Mathematics", "Logic, sets and graphs.", InfinityIcon, "#f08a4b", "moon"],
  ]),
  ...make("science", [
    ["physics", "Physics", "Matter, energy, space and time.", Atom, "#5b86e5", "ring"],
    ["chemistry", "Chemistry", "Reactions, elements and molecules.", FlaskConical, "#4fae7c", "clouds"],
    ["biology", "Biology", "Life, genes and cells.", Dna, "#7ab648", "craters"],
    ["environment", "Environment", "Climate, rocks and oceans.", Globe, "#3fb6c8", "bands"],
  ]),
  ...make("business", [
    ["marketing", "Marketing", "Brands, ads and sales.", Megaphone, "#e2556f", "moon"],
    ["finance", "Finance & Investing", "Money, stocks and saving.", Coins, "#c9a227", "ring"],
    ["entrepreneurship", "Entrepreneurship", "Start and grow a business.", Rocket, "#f08a4b", "clouds"],
    ["project-management", "Project Management", "Plan work and finish it.", ClipboardList, "#8a93a8", "bands"],
  ]),
  ...make("humanities", [
    ["history", "History", "People, events and turning points.", Scroll, "#b98a5e", "craters"],
    ["psychology", "Psychology", "Why people think and act as they do.", Microscope, "#e46aa8", "ring"],
    ["sociology", "Sociology", "Groups and society.", Users, "#3fb6c8", "moon"],
    ["philosophy", "Philosophy", "Ethics, truth and meaning.", Lightbulb, "#e9a23b", "bands"],
  ]),
  ...make("arts", [
    ["graphic-design", "Graphic Design", "Colour, type and layout.", Palette, "#e46aa8", "clouds"],
    ["ui-ux", "UI/UX Design", "Screens that are easy to use.", PenTool, "#8b6cf0", "moon"],
    ["architecture", "Architecture", "Buildings and the spaces between.", Building2, "#8a93a8", "bands"],
    ["language", "Language Learning", "Speaking, grammar and fluency.", Smartphone, "#4fae7c", "ring"],
    ["economics", "Economics", "Markets and policy.", Landmark, "#c9a227", "craters"],
    ["music", "Music Theory", "Rhythm, melody and composition.", Music, "#5b86e5", "ring"],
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

// Up to two planets that fit what the user chose in the setup: one for the area, one for the goal
const AREA_PLANETS = { voice: "communication", presence: "posture", words: "charisma", knowledge: "self-discipline" };
const GOAL_PLANETS = {
  interviews: ["confidence", "communication"],
  speaking: ["communication", "confidence"],
  social: ["emotional-intelligence", "charisma"],
  learning: ["self-discipline", "motivation"],
};

export function goalPicks(goal, area) {
  const picks = [AREA_PLANETS[area], ...(GOAL_PLANETS[goal] ?? [])].filter(Boolean);
  return [...new Set(picks)].slice(0, 2);
}

# Mascot and onboarding

Links: [product spec](product-spec.md) · [pricing](pricing.md) · [roadmap](roadmap.md)

## Pip

PersonaAI's own mascot: a small round purple character with a spark. Koji is the inspiration for the *role*
(a companion who guides), not the shape, artwork or lines.

- **Personality:** a practice partner, not a judge. Curious, brief, never sarcastic about a mistake.
- **Moods:** `hello`, `think`, `cheer`, `oops` (`app/components/pip/Pip.jsx`). Motion stops when the user asks for reduced motion.
- **Appears:** setup, dashboard, answer reactions, session end, landing sample. It must not cover controls.

**Voice rules**
- One or two sentences.
- Name the effort, then the next step: "Your pace was steady. Try one pause before your example."
- No guilt about missed days: "Welcome back. One short session?"
- No health or therapy claims.

## Setup questions (live at `/onboarding`)

Five one-tap questions, skippable, editable from Settings.

| Question | Choices | Changes today | Still to do |
|---|---|---|---|
| Goal | Interviews, speaking up, social situations, learning | Module order, recommendation, default coach scenario | Starter path; quiz and lesson topics |
| Confidence area | Voice and pace, eye contact and posture, words, subject knowledge | **Nothing** | Lead coach feedback with it; bias the recommendation |
| Daily pace | Light 30 XP, Regular 60, Serious 120 | Daily goal | Session length; reminder suggestion |
| Coaching style | Gentle, direct, playful | Pip's reactions, mentor tone | Coach and lesson feedback tone |
| Mentor | Male, female | Social Mentor avatar and voice | |

## How the app should adapt (v1)

| Signal | Adaptation |
|---|---|
| Goal + area | Choose the 7-day path and the dashboard headline |
| Area | Coach report opens with that measure and its trend |
| Recent scores | Suggest harder difficulty after 3 good sessions, easier after 3 hard ones |
| Unfinished work | Offer to resume first (done) |
| 2+ days away | Shorter "welcome back" session |
| Time of usual practice | Offer a reminder at that time, only with consent |

Keep it rule-based and explainable: every recommendation says why. No AI calls are needed to choose the next step.

## One optional question for later

"Is there a date you're preparing for?" (interview or presentation). It turns the path into a countdown.
Ask it after the third session, not during setup.

## Measure

Setup completion and skip rate, drop-off per question, first session started, and how often the recommended
step is the one taken.

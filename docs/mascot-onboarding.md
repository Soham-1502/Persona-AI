# Mascot and onboarding

Links: [product spec](product-spec.md) · [pricing](pricing.md) · [roadmap](roadmap.md)

## Pip

PersonaAI's own mascot: a speech bubble that is alive. Koji by Brilliant is the inspiration for the *role*
(a companion who guides), not the shape, artwork or lines.

**Look** (`app/components/pip/Pip.jsx`, 100 × 100 SVG)
- A soft, slightly uneven bubble with a small tail at the bottom left.
- The site's violet: `#d9c6ff` at the top left, `#9b74e0`, and `#6a48b8` at the bottom, with a soft pink glow at the
  lower edge and one small highlight.
- Two large white oval eyes with dark pupils and a light dot, a small mouth, and a gold spark floating at the top right.
- Readable from 44 px to 160 px, on light and dark.

- **Personality:** a practice partner, not a judge. Curious, brief, never sarcastic about a mistake.
- **Movement:** eyes and face turn towards the mouse or the last touch, it blinks at uneven times, breathes, and
  drops in the first time. With reduced motion only the face changes. Off screen or in a hidden tab nothing runs.

| Mood | Face and movement | Used |
|---|---|---|
| `hello` | Smile, tilts its head and wiggles its tail | Resting |
| `think` | Looks up, three dots | While a quiz answer is checked |
| `cheer` | Closed happy eyes, jumps, sparks | Right answer, goal done, after a setup choice |
| `oops` | Worried brows, short shake | Wrong answer |
| `listen` | Leans in, sound rings | While the quiz microphone is on |
| `talk` | Mouth moves, tail wiggles | Setup introduction |

`lib/pip.js`: `pipSay` and `pipAnswer` open a message; `pipActivity` only changes the corner Pip's mood.
- **Appears:** setup, dashboard, answer reactions, session end, landing sample. It steps out of the way whenever it would cover a control.

**Voice rules**
- One or two sentences.
- Name the effort, then the next step: "Your pace was steady. Try one pause before your example."
- No guilt about missed days: "Welcome back. One short session?"
- No health or therapy claims.

## Setup questions (live at `/onboarding`)

On the first visit Pip drops into the middle, says "Hi, I'm Pip! I'll be your practice partner." and moves up beside
the first question (under 2 seconds, skipped by any click or key, once per browser).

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

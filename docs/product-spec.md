# PersonaAI product spec

Status: draft, December 2026. Related: [mascot and onboarding](mascot-onboarding.md) · [pricing](pricing.md) · [roadmap](roadmap.md)

## Vision

A few minutes of speaking practice a day, with a coach that knows what you're working on. Brilliant makes learning
feel guided and rewarding; PersonaAI does that for confidence and communication, where you practise by **speaking**.

## Target users

| Priority | Who | Job to be done | Main modules |
|---|---|---|---|
| 1 | College students and fresh graduates facing placements | "Don't let me freeze in the interview." | Confidence Coach, Social Mentor |
| 2 | Early-career professionals | "Help me speak up in meetings and presentations." | Confidence Coach, Micro-Learning |
| 3 | People who find social situations hard | "Let me rehearse before the real thing." | Social Mentor |

Launch market: India, adults (18+), English. Start with user 1: a clear deadline and a reason to pay.
These are assumptions. Talk to 10 to 15 such users before building for them.

## Core loop

1. **Open:** Pip greets you and shows one recommended next step.
2. **Practise:** 4 to 8 minutes in one module, answering out loud or in chat.
3. **Feedback:** what went well, what to try next, and "Why?".
4. **Reward:** XP toward the daily goal, streak, next step.
5. **Return:** reminder email or push; a streak freeze forgives one missed day.

## What exists today

| Area | In the repo | Gap before selling |
|---|---|---|
| Modules | InQuizzo, Confidence Coach, Social Mentor, Micro-Learning | Each looks and ends differently |
| Personalisation | Five setup questions, Pip, recommendation (`lib/personalize.js`) | Confidence area is saved but unused; coach feedback ignores style |
| Progression | XP, daily goal, streaks, freezes (`lib/progress.js`) | No path or levels; no "am I improving?" view |
| Accounts | Email code or Google, cookie login, account deletion | Real email delivery not yet verified |
| Money | Free vs Pro table and waitlist | No payments, plans or per-plan limits |
| Measurement | Opt-in daily page counts | Cannot measure activation, retention or cost |

## v1 launch scope

**Must have**
- Everything on the live site, tested with real AI keys, camera, microphone and phones.
- Personalisation that shows: every setup answer changes something visible.
- A **7-day starter path** per goal, so day 2 has a reason to exist.
- A **progress view**: coach scores, pace and filler words over time (already saved per session).
- Free and Pro plans with real limits and payment ([pricing](pricing.md)).
- Basic product events and per-user AI cost.

**Not in v1:** native apps, teams or colleges, leaderboards, new modules, other languages, custom avatars.

## Principles

- The first session is free and comes before any upgrade message.
- Never lock a streak or saved history behind payment.
- Scores and XP are decided on the server.
- No testimonials, user counts or partner logos until they are real.
- Honest labels: AI feedback can be wrong.

## Success measures (starting targets, to revise after 4 weeks of data)

| Measure | Target |
|---|---|
| Signed up and finished a first session the same day | 50% |
| Back within 7 days | 25% |
| Weekly active users with 3 or more active days | 30% |
| Free to Pro within 30 days | 2 to 4% |
| AI cost per paying user | under 20% of what they pay |

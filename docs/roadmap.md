# Roadmap

Links: [product spec](product-spec.md) · [mascot and onboarding](mascot-onboarding.md) · [pricing](pricing.md)

Durations assume one developer and are rough. Move on when the exit test passes, not on a date.

## Phase 0: Stabilise (about 2 weeks)

- [ ] Review `fix/auth-security` and merge it to `main`. Vercel publishes `main`, so none of this work is live yet.
- [ ] Set live email settings; confirm sign-up codes and password reset arrive. Test Google sign-in.
- [ ] Check every AI model name in the code. `gemini-1.5-flash` is [shut down](https://ai.google.dev/gemini-api/docs/changelog),
      and `gemini-2.0-flash` had a [June 2026 shutdown date](https://ai.google.dev/gemini-api/docs/deprecations).
- [ ] Try all four modules on a real phone and laptop with AI keys, camera and microphone, including session-end screens.
- [ ] Make day counting consistent: XP and streaks use the user's time zone, dashboard periods use India time.
- [ ] Fix small faults: clipped "Confidence Coach" chart tab, broken sidebar avatar; check that the quiz mic restarts
      cleanly on the next question (seen only in an automated test).
- [ ] Remove stray root files (`status_output.txt`, `test-api.js`, `test-groq.js`, `verify-fallback.js`, `error.html`, the test-case `.docx`) after checking none is needed.
- [ ] Add error monitoring.

**Exit:** a new user can sign up and finish a session in each module on the live site without help.

## Phase 1: Personal and worth returning to (about 3 weeks)

- [ ] Product events: sign-up, setup, first session, session end, return. Per-user AI cost.
- [ ] Use the confidence area; apply coaching style to coach and lesson feedback.
- [ ] 7-day starter path per goal, interviews first.
- [ ] Progress view with coach score, pace and filler words over time.
- [ ] One shared session-end screen and feedback pattern across modules.
- [ ] Test with 10 to 15 target users.

**Exit:** 50% of new users finish a first session, and testers can say why the app suggested what it did.

## Phase 2: v1 launch, paid (about 4 weeks)

- [ ] Clear the risks in [pricing](pricing.md#risks-to-clear-before-charging): paid AI, hosting, email, speech, YouTube review.
- [ ] Plans, daily limits and Razorpay.
- [ ] Refund policy, updated Terms and Privacy, 18+ statement.
- [ ] Founding-price rollout to the waitlist, then public launch.

**Exit:** 20 paying users, no unresolved payment faults for 2 weeks, AI cost within target.

## v2 ideas (pick from data, don't commit yet)

- Countdown plan for an interview date.
- Mock interview from a résumé or job description.
- Live back-and-forth voice conversation with the mentor.
- College and placement-cell plans with a cohort view.
- Hindi and other languages.
- Friends and weekly challenges.
- Installable mobile app.
- Own lesson library, to depend less on YouTube.

## Decisions needed from the owner

| Decision | Suggested | Needed by |
|---|---|---|
| First audience | Placement students | Phase 1 |
| Price and free limits | ₹299 / ₹1,999, table in pricing | Phase 2 |
| 18+ only at launch | Yes | Phase 2 |
| Keep Micro-Learning on YouTube | Yes for free use, pending review | Phase 2 |

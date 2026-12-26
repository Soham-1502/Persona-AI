# Pricing and monetisation

Links: [product spec](product-spec.md) · [mascot and onboarding](mascot-onboarding.md) · [roadmap](roadmap.md)

Status: **proposal**. Prices and limits are starting points to test, not measured.

## Plans

The landing page already promises two planned Pro extras: higher daily AI practice limits, and longer progress
history and reports. This plan keeps that promise.

| | Free | Pro |
|---|---|---|
| Price | ₹0 | ₹299/month or ₹1,999/year |
| All four modules, daily plan, XP, streaks, freezes, reminders | Yes | Yes |
| Confidence Coach reports | 3 a day | 20 a day |
| Social Mentor messages | 15 a day | 100 a day |
| InQuizzo sessions (10 questions) | 3 a day | 15 a day |
| Lesson AI (quiz and explanation feedback) | 2 lessons a day | 15 a day |
| Model answers from the coach | 1 a day | 10 a day |
| Progress history and reports | Last 14 days | Everything, with trends and a downloadable report |

- Watching lesson videos is **never** limited or sold (see Risks).
- Free data is kept, not deleted; upgrading reveals it.
- Each free limit must still allow the Serious goal (120 XP). Check this with real scores.
- Daily limits are **new**: today there are only hourly abuse limits, so free users get less than now. Introduce
  them at the same time as Pro, and tell existing users first.

## Upgrade moments

Show Pro only when a limit is reached (after the session, never mid-answer), on an older history view, and on the
pricing section. No pop-ups before the first session.

## Limits: how to build them

- Today: per-user hourly limits through `requireUser(req, { limit })`, for example mentor 100 and coach reports 40.
  Keep them as abuse protection.
- Add `lib/plans.js` with one table of daily limits, and a helper built on `takeSlot()` with a one-day window.
  Count a day in the user's time zone.
- Enforce on the server only. Reply with a clear code (such as `PLAN_LIMIT`) so the page can show the upgrade card.
- Do not count a failed AI call.

## Payment integration plan

**Provider: Razorpay Subscriptions** (rupees, UPI Autopay and cards). Stripe in India is
[invite-only](https://support.stripe.com/questions/india-faq). UPI debits are capped at
[₹15,000 by default](https://razorpay.com/docs/payments/subscriptions/supported-payment-methods), well above these
prices. Get the actual fee quote from Razorpay; UPI subscription pricing is not clearly published.

1. **Before code:** business registration and Razorpay KYC, GST advice, refund and cancellation policy, updated Terms and Privacy.
2. **Data:** on `User`, `plan` (`free`/`pro`) and `planUntil`. A new `Subscription` model, added to account deletion:
   cancel the mandate, and keep only the payment records the law requires.
3. **Routes:** `billing/checkout` (create subscription), `billing/webhook` (verify the signature on the raw body,
   ignore repeated events), `billing/cancel`.
4. **Truth:** only a verified webhook changes the plan. The browser's success callback just shows "confirming".
5. **Page rules:** add Razorpay's addresses to the list in `next.config.mjs`.
6. **UI:** upgrade card, plan and cancel in Settings, receipts by email.
7. **Tests:** bad signature, repeated event, failed renewal, grace period, cancel, account deletion.
8. **Rollout:** test mode, then 20 waitlist users with a founding price, then everyone.

## Unit economics to check first

Log tokens and audio seconds per feature for two weeks. Cost of a heavy Pro user must stay well under ₹299 after
fees and tax. If not, lower limits before launch, not after.

## Risks to clear before charging

| Risk | Why it matters | Action |
|---|---|---|
| Free AI keys rotated across accounts | Likely against provider terms and unreliable | Move to paid API accounts |
| Vercel Hobby is [non-commercial only](https://vercel.com/docs/limits/fair-use-guidelines) | Charging users breaks it | Move to Pro |
| YouTube [forbids charging to watch embedded videos](https://developers.google.com/youtube/terms/developer-policies) | Micro-Learning depends on them | Never gate videos; get the AI-extras limit reviewed |
| Transcript fetching (`youtube-transcript-plus`) | Unofficial access to YouTube | Legal review; fall back to own or licensed lessons |
| `google-tts-api` | Unofficial speech service | Replace with a licensed one |
| Gmail for sign-up codes | Low daily sending limit | Use a transactional email service |
| Children's data | India's DPDP Rules need [parental consent for under-18s](https://www.bassberry.com/news/indias-data-privacy-rules-what-your-business-needs-to-know/) from May 2027 | Launch 18+ and say so at sign-up |

This is not legal or tax advice.

# PersonaAI

A website for practising quizzes, speaking, social situations and short video lessons with AI.

| Part | Address | What it does |
|---|---|---|
| InQuizzo | `/inquizzo` | Voice quizzes with AI questions |
| Confidence Coach | `/confidence-coach` | Speaking practice with camera and microphone feedback |
| Social Mentor | `/social-mentor` | Chat about social situations, with a talking avatar |
| Micro-Learning | `/micro-learning` | YouTube lessons with a quiz and a speaking round |
| Dashboard | `/dashboard` | What to do today, daily goal, streak, progress and reminders. With the site closed, reminders come by email or push, up to 30 minutes late |
| Setup | `/onboarding` | Five questions: goal, confidence area, daily pace, coaching style, mentor |

Built with Next.js 16 (App Router), React 19, MongoDB (Mongoose) and Tailwind CSS.

XP, streaks and recommendations are worked out on the server in `lib/progress.js` and `lib/activity.js`; the choices and their wording are in `lib/personalize.js`. Pip, the mascot, is in `app/components/pip/`.

Text is read aloud with the voices of the browser (`lib/speak.js`), so no speech service or key is needed. Which voices there are depends on the browser and the device, and some are processed by the browser maker.

## Start it on your computer

You need Node.js 22 or newer and a MongoDB database.

```bash
npm install
```

Copy `.env.example` to `.env.local` and fill it in. The file explains where each value comes from.

Signing up with an email address sends a code to it. Without `EMAIL_USER` and `EMAIL_PASS`, `npm run dev`
prints that code in the terminal instead. The live site needs both, or only Google sign-up works.

```bash
npm run dev
```

Then open http://localhost:3000.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Starts the site for development |
| `npm test` | Runs the automated tests |
| `npm run check:ai` | Asks every AI model one short question, using the keys in `.env.local` |
| `npm run build` | Makes the production version |
| `npm start` | Runs the production version |
| `npm run lint` | Checks the code style |

## Tests

`npm test` never touches your database. It starts its own temporary MongoDB, and Google, email and the
AI services are replaced by stand-ins. The first run downloads MongoDB, so it takes longer.

GitHub runs the lint check, the tests and the build on every push (`.github/workflows/test.yml`).

## Where things are

| Folder | Contents |
|---|---|
| `app/` | Pages, and the server routes in `app/api/` |
| `app/components/` | Parts of the pages |
| `components/ui/` | Basic buttons, dialogs and inputs |
| `lib/` | Shared code. `lib/api.js` has the login check, usage limits and input checks for routes |
| `models/` | What is stored in MongoDB |
| `services/reminders/` | Reminders and the daily summary email |
| `lib/report-error.js` | Errors are kept in the database for 30 days and emailed to `EMAIL_USER`. No outside service gets them |
| `tests/` | Automated tests |

Rules worth knowing:

- Wrap every new route in `route()`, and call `requireUser()` first unless guests may use it. `route()`
  also refuses changes sent from other websites.
- The login is a cookie that scripts can't read. In the browser, call the app's routes with `authFetch()`.
- Pages may only load from the services listed in `next.config.mjs`. Add a new outside service there.
- Answers and points are decided on the server. Never trust a score sent by the browser.
- A new model with a `userId` must be added to `app/api/auth/account/route.js`, so deleting an account stays
  complete. A test checks this.

## Put it online

The site runs on Vercel, which publishes the `main` branch. Add the values from `.env.example` under
**Settings > Environment Variables** first. `vercel.json` sets two
[Vercel Schedules](https://vercel.com/docs/schedules): reminders are delivered every 15 minutes, and the
daily summary and cleanup run at 8:00 India time. Schedules run only on the live site.

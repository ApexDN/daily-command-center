# Meraki

Meraki is a dark, local-first daily command center that keeps the calendar, tasks, gym
split and meals on one screen — with a live **Now & Next** strip that tells you
exactly what to do next.

Built with the **Midnight Obsidian** palette: near-black `#06080F`, deep navy
`#0D1322`, cobalt `#2563EB` and ice `#38BDF8`.

![stack](https://img.shields.io/badge/React-19-0b1120?style=flat-square&logo=react)
![stack](https://img.shields.io/badge/TypeScript-7-0b1120?style=flat-square&logo=typescript)
![stack](https://img.shields.io/badge/Tailwind-4-0b1120?style=flat-square&logo=tailwindcss)
![stack](https://img.shields.io/badge/Firebase-Firestore-0b1120?style=flat-square&logo=firebase)
![stack](https://img.shields.io/badge/Vite-8-0b1120?style=flat-square&logo=vite)

## What it does

- **Empty first run.** No demo blocks, meals or fake weights. Sign in and your
  workspace is blank until you add something.
- **Cloud sync + offline cache.** Google sign-in, Firestore realtime listeners,
  IndexedDB persistence. Add a block on your phone, see it on the laptop.
- **Now & Next banner.** Live countdown for the running block, progress hairline,
  and what comes next.
- **Day / week calendar.** Custom hour grid, 15-minute snapping, drag to move,
  bottom-edge resize, click an empty slot to create, edit/delete modal.
- **Drag-to-schedule tasks.** Drag a to-do onto a slot; it stays linked. Complete
  it from either side. Auto-schedule to the next free 30-minute gap.
- **Gym split builder + tracker.** Add training days (weekday, time, exercises,
  sets/reps). Per-set check-offs, body-weight log, and a 90-second rest timer
  with a Web Audio chime that survives tab switches.
- **Meal builder + macros.** Add meals with time, kcal and protein; check them
  off as you eat and macros roll up. Meals become calendar blocks automatically.
- **AI chat (Gemini + voice).** Talk or type to Meraki: it creates, moves,
  deletes and completes tasks/blocks/meals/gym for you, resolves time clashes
  by value, and reads its replies aloud. The Gemini key stays server-side in
  `api/chat.js` (see SETUP.md §5).
- **Email reminders.** A scheduled job warns you 10 minutes before and at the
  start of each block, sent to your inbox via Resend.
- **Mobile layout.** Bottom tab bar (Today / Calendar / Gym / Meals); the desktop
  three-rail layout collapses cleanly. Installable-friendly viewport metadata.

## Stack

React 19 · TypeScript · Vite · Tailwind CSS v4 (CSS-first `@theme`) ·
Zustand persist · Firebase Auth + Firestore · date-fns · lucide-react.

## Quick start

```bash
npm install
npm run dev
```

Runs immediately in **local mode** (browser storage). To enable Google sign-in
and cross-device sync, follow **[SETUP.md](./SETUP.md)** — create a Firebase
project, paste the six `VITE_FIREBASE_*` values into `.env.local`, publish the
rules in `firestore.rules`, and rebuild.

### Deploy

- **GitHub Pages:** automatic on every push to `main` via
  `.github/workflows/deploy.yml`. Add the `VITE_FIREBASE_*` values as repository
  **Actions variables**.
- **Vercel:** import the repo, framework **Vite**, output `dist`, add the same
  env vars. No server needed.
- **Email reminders:** `.github/workflows/reminders.yml` runs every 5 minutes
  using `scripts/send-reminders.mjs`; add the three Actions secrets described in
  SETUP.md.

## Data

Cloud mode stores everything under the signed-in account:

```
users/{uid}
  blocks/{blockId}            date, title, category, start, end, status, origin?
  todos/{todoId}              title, priority, estimateMin, blockId?, doneAt?
  mealTemplates/{id}          name, time, calories, protein, items
  mealLogs/{templateId_date}  templateId, date          ← deterministic id
  workoutTemplates/{id}       splitName, weekday, start, durationMin, exercises[]
  workoutLogs/{templateId_date} templateId, date, doneSets[]
  weights/{date}              kg                        ← deterministic id
  settings/main               reminderEmail, leads, timezone, deletedRoutineKeys
  chat/{messageId}            role, text, createdAt
  reminderSends/{blockId_lead} bookkeeping for the email job
```

Routine blocks get deterministic ids (`meal_<id>_<date>`,
`gym_<id>_<date>`), so two devices materializing the same day cannot duplicate
them. Firestore rules in [`firestore.rules`](./firestore.rules) scope every path
to `request.auth.uid`.

Local mode stores the same shape under `dcc-store-v2` in `localStorage`.

## Commands

```bash
npm run dev        # vite dev server
npm run build      # tsc -b && vite build
npm run preview    # serve dist
npm run lint       # oxlint
```

## Status and next steps

Shipped: empty-first-run UI, Google auth gate, Firestore sync + offline cache,
meal/gym builders, email-actions reminder job, Gemini voice chat, Pages deploy.

Next:

1. Web Push/FCM for reminders that don't depend on email.
2. 90-day consistency heatmap from `dailyStats` rollups.
3. Import the exported JSON back into a cloud account.

## License

MIT

# Command Center

A dark, local-first daily command center that keeps the calendar, tasks, gym split and meals on one screen — with a live **Now & Next** strip that tells you exactly what to do next.

Built with the **Midnight Obsidian** palette: pure black `#06080F`, deep navy `#0D1322`, cobalt `#2563EB` and ice `#38BDF8`.

![stack](https://img.shields.io/badge/React-19-0b1120?style=flat-square&logo=react)
![stack](https://img.shields.io/badge/TypeScript-7-0b1120?style=flat-square&logo=typescript)
![stack](https://img.shields.io/badge/Tailwind-4-0b1120?style=flat-square&logo=tailwindcss)
![stack](https://img.shields.io/badge/Vite-8-0b1120?style=flat-square&logo=vite)

## What it does

- **Now & Next banner** — live countdown for the running block, progress hairline, and what comes after.
- **Day / week calendar** — custom hour grid with 15-minute snapping, drag to move, bottom-edge resize, click an empty slot to create.
- **Drag-to-schedule tasks** — drag a to-do onto any slot; the task stays linked to the block. Unschedule and it returns to the list.
- **One-tap to-do list** — priorities, estimates, auto-schedule to the next free hour, completed state.
- **Gym split tracker** — 5-day Push/Pull/Legs/Upper/Lower templates, per-set check-offs, 90-second rest timer with a Web Audio chime that keeps time across tab switches, body-weight log.
- **Meal checklist** — four reusable meals with protein/calorie roll-up and a progress meter.
- **Mobile layout** — bottom tab bar (Today / Calendar / Gym / Meals); the desktop three-rail layout collapses cleanly.
- **Local-first persistence** — state is saved to `localStorage`, so it works offline and survives reloads with no backend.

## Status

This is the first milestone. Working today:

- Calendar, tasks, meals, gym tracking, rest timer, Now & Next countdown.
- Routine materialization: gym blocks (Mon–Fri) and meal blocks are created for each visible day, idempotently.
- Optimistic local persistence.

Next milestones:

1. Supabase auth + Postgres sync across phone and laptop (RLS on every table).
2. Notification + chime 10 minutes before and at the start of every block.
3. `Ctrl/⌘ + K` quick capture (`"Call A tomorrow 5pm"`), missed-block rescheduler.
4. 90-day consistency heatmap, PWA install, Vercel deploy.

## Run locally

```bash
npm install
npm run dev
```

Build and preview:

```bash
npm run build
npm run preview
```

## Data

Everything lives under the `dcc-store-v1` key in `localStorage`. To reset the demo data, open devtools → Application → Local Storage → delete that key and reload. The first load seeds the current day with sample project blocks, five tasks, four meals and a 5-day gym split.

## Layout

```
src/
  components/   banner, calendar, task + meal panels, gym card, rest timer, editor, nav
  hooks/        useNow (scoped ticking), useMediaQuery
  lib/          time math, overlap layout, category theme, Web Audio chime
  store/        zustand + persist store (blocks, todos, meals, workouts, weights)
```

## Deploy

GitHub Pages deploys automatically on every push to `main` via `.github/workflows/deploy.yml`. Vercel also works with zero config — import the repo, framework preset **Vite**, build `npm run build`, output `dist`.

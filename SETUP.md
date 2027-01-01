# Meraki setup

The app runs immediately in **local mode** (browser storage, zero config). To
turn on real sync, email reminders and the AI chat backend later, follow the
steps below. Nothing here needs to be done in order except Firebase first.

---

## 1. Firebase project (5 minutes)

1. Open [console.firebase.google.com](https://console.firebase.google.com) →
   **Add project**. Turn Analytics **off**.
2. **Build → Authentication → Get started**.
   - Enable **Google**, pick a support email, save.
   - Under **Settings → Authorized domains** add:
     - `localhost`
     - `apexdn.github.io` (for the Pages deploy)
     - your Vercel domain once you have it (e.g. `daily-command-center.vercel.app`)
3. **Build → Firestore Database → Create database**.
   - Choose **Production mode**.
   - Pick a region close to you (`asia-south1` for Sri Lanka, `europe-west1`, …).
4. **Project settings (gear) → Your apps → Web `</>`** → register an app.
   Copy the `firebaseConfig` values.
5. Deploy the security rules. Either:
   - **Firestore → Rules** tab → paste `firestore.rules` → **Publish**, or
   - CLI: `npx firebase-tools deploy --only firestore:rules --project <project-id>`

The rules keep each account inside `users/{uid}/…`; no other signed-in user can
read or write your data. Keys in the browser are public by design — the rules
are the boundary.

---

## 2. Local development

```bash
cp .env.example .env.local
```

Fill the six `VITE_FIREBASE_*` values from the web app config:

```dotenv
VITE_FIREBASE_API_KEY=AIza...
VITE_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your-project
VITE_FIREBASE_STORAGE_BUCKET=your-project.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=1234567890
VITE_FIREBASE_APP_ID=1:1234567890:web:abcd1234
```

```bash
npm install
npm run dev
```

First screen is Google sign-in. First sign-in is **completely empty** — no demo
blocks, meals or splits. Everything you add writes to
`users/{uid}/…` and appears on your other devices via realtime listeners.

> Escape hatch: **Use this device only** on the sign-in screen keeps working
> with `localStorage`, no account required. You can switch later from Settings.

---

## 3. Deploy

### GitHub Pages (already wired)

The workflow reads build-time values from **repository variables** (not
secrets):

1. Repo → **Settings → Secrets and variables → Actions → Variables** → **New repository variable**.
2. Add each name with the same value as `.env.local`:

```
VITE_FIREBASE_API_KEY
VITE_FIREBASE_AUTH_DOMAIN
VITE_FIREBASE_PROJECT_ID
VITE_FIREBASE_STORAGE_BUCKET
VITE_FIREBASE_MESSAGING_SENDER_ID
VITE_FIREBASE_APP_ID
```

3. **Actions → Deploy to GitHub Pages → Run workflow** (or push a commit).

### Vercel

1. [vercel.com/new](https://vercel.com/new) → import `ApexDN/daily-command-center`.
2. Framework preset **Vite**; build `npm run build`; output `dist`.
3. **Settings → Environment Variables** → add the same six `VITE_FIREBASE_*`
   values for Production + Preview, then redeploy.
4. Add the resulting Vercel domain to Firebase **Authorized domains**.

No server or rewrites are needed — the app is a static bundle.

---

## 4. Email reminders

Reminders are sent by a scheduled **GitHub Actions** job
(`.github/workflows/reminders.yml` → `scripts/send-reminders.mjs`). The browser
cannot email you while it is closed, so the job wakes up every 5 minutes, reads
your calendar with the Admin SDK, and sends through [Resend](https://resend.com).

1. Create a free Resend account. Use the **same email** you sign in with.
2. Create an API key.
3. Firebase → **Project settings → Service accounts → Generate new private key**.
   Download the JSON. You will paste the entire JSON as one secret value.
4. GitHub → **Settings → Secrets and variables → Actions → Secrets**:

| Secret | Value |
|---|---|
| `FIREBASE_SERVICE_ACCOUNT` | the whole service-account JSON, one line |
| `RESEND_API_KEY` | `re_...` |
| `REMINDER_FROM` | `Meraki <onboarding@resend.dev>` (or your verified domain sender) |

5. Under **Variables**, add `APP_URL` = your live URL
   (`https://apexdn.github.io/daily-command-center/`).
6. In the app → **Settings → Email reminders**: turn it on, confirm the address,
   pick lead times (default `10 min` and `at start`). These save to Firestore.
7. Test: **Actions → Email reminders → Run workflow**.

Notes:

- Resend's sandbox sender `onboarding@resend.dev` can only deliver to the email
  that owns the Resend account. That is exactly your case. For other recipients,
  verify a domain in Resend and change `REMINDER_FROM`.
- GitHub cron is best-effort: runs can be a few minutes late, and scheduled
  workflows pause after ~60 days without repository activity (run it manually or
  push a commit to wake it).
- Without `RESEND_API_KEY` the script runs in dry-run mode and only logs.
- Already-sent reminders are recorded in `users/{uid}/reminderSends/{blockId}_{lead}`
  so retries don't spam you.

---

## 5. AI chat (Gemini + voice)

The chat drawer is fully wired: tap the **mic** to talk, Meraki transcribes
you (browser Speech Recognition), sends the message plus your next 14 days of
blocks/tasks (and meal/workout templates) to `api/chat.js`, and Gemini replies
with text **and structured actions** — create/move/delete/complete/schedule
tasks, blocks, meals, gym, notes — which the app executes through the same
store as manual taps (so everything syncs to Firestore and supports Undo).
Replies are **read aloud** when the speaker toggle is on (browser
`speechSynthesis`, free). On a time clash the AI keeps the more valuable item
and moves the other, explaining the decision in its reply.

One-time setup — the key is **server-only**, never in the browser bundle:

1. Create a free key at <https://aistudio.google.com/apikey>.
2. **Local dev:** add to `.env.local` (the Vite dev server mounts the same
   endpoint at `/api/chat`, so plain `npm run dev` works):

   ```dotenv
   GEMINI_API_KEY=AIza...
   # optional: GEMINI_MODEL=gemini-2.5-flash
   ```

3. **Deployed (Vercel):** Project → Settings → Environment Variables →
   add `GEMINI_API_KEY` (Production + Preview), then **redeploy**.
   Do **not** commit it to `.env.production` or any `VITE_*` variable.
4. GitHub Pages is a static host with no server — AI chat only works on the
   Vercel (or local-dev) deployment. Without a key the endpoint returns a
   clear “AI is not configured yet” message and the rest of the app is
   unaffected.

Notes:

- Voice *input* needs Chrome (Android/desktop) for full support; iPhone
  Safari speech recognition depends on the network/browser.
- Voice *output* (the AI talking back) uses Gemini TTS (`api/tts.js`) with
  the mature male voice **Charon** — clear and natural, same server key, no
  extra setup. Change with `GEMINI_TTS_VOICE` (other male voices: `Fenrir`,
  `Orus`, `Puck`) or `GEMINI_TTS_MODEL`. If the TTS call fails (no key,
  offline), speech automatically falls back to the best mature male voice
  the device's browser `speechSynthesis` offers.
- Signed-in users' Firebase ID tokens are verified server-side when
  `FIREBASE_SERVICE_ACCOUNT` is configured; local-mode users send no token.
- Bound cost/abuse with a quota on the key in Google AI Studio
  (AI Studio → API keys → set a limit).

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| `auth/unauthorized-domain` | Add the domain in Firebase Auth → Settings → Authorized domains. |
| Sign-in popup blocked | The app falls back to redirect automatically; allow popups for the site. |
| App shows **Local** badge | `VITE_FIREBASE_*` missing at build time. Add them and rebuild/redeploy. |
| Signed in but empty | That is correct on the first run. Create a block, task or meal. |
| Two devices disagree | Check both use the same Google account and show **Synced**. |
| Reminder never arrives | Run the workflow manually, check the Actions log, confirm `remindersEnabled` and the email in Settings. |
| Need a backup | Settings → **Export JSON**, or copy `dcc-store-v2` from localStorage while in local mode. |

## LeadPilot connection (companion web app)

LeadPilot (`~/Projects/leadpilot`, https://github.com/ApexDN/leadpilot,
https://leadpilot-silk-ten.vercel.app) shares this Firebase project/account.
It writes `users/{uid}/leads` + `leadCalls`; Meraki syncs both collections
live. A LeadPilot callback writes a todo + block here with
`source: "leadpilot"` / `sourceRef: <leadId>` ("from LeadPilot" badge in
Tasks; calendar block so reminders fire). Meraki AI actions: `create_lead`,
`update_lead`, `delete_lead`, `log_lead_call`, `schedule_lead_callback`.
`/api/chat` allows CORS from LeadPilot Vercel origins so LeadPilot's AI
drawer uses this same endpoint/key. Firebase authorized domains must include
the LeadPilot production domain (already added: leadpilot-silk-ten.vercel.app).

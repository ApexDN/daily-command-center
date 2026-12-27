/**
 * Email reminder job (GitHub Actions entry point).
 *
 * Runs outside the browser and emails the signed-in user when calendar
 * blocks / scheduled tasks are about to start, plus a daily digest of
 * unscheduled open tasks. Logic lives in reminder-core.mjs, shared with
 * the Vercel endpoint in api/reminders.js.
 *
 * Required env:
 *   FIREBASE_SERVICE_ACCOUNT  full service-account JSON (one line)
 *   RESEND_API_KEY            https://resend.com api key
 * Optional:
 *   REMINDER_FROM             e.g. "Meraki <onboarding@resend.dev>"
 *   APP_URL                   link included in the email
 *
 * Without FIREBASE_SERVICE_ACCOUNT it exits cleanly, so the workflow can exist
 * before the project is configured. Without RESEND_API_KEY it runs in dry-run
 * mode and only logs what it would send.
 */
import { cert, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'
import { runReminders } from './reminder-core.mjs'

const APP_URL =
  process.env.APP_URL || 'https://apexdn.github.io/daily-command-center/'
const FROM = process.env.REMINDER_FROM || 'Meraki <onboarding@resend.dev>'
const RESEND_KEY = process.env.RESEND_API_KEY || ''
const DRY_RUN = !RESEND_KEY

function parseServiceAccount() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT
  if (!raw) return null
  const parsed = JSON.parse(raw)
  if (typeof parsed.private_key === 'string') {
    parsed.private_key = parsed.private_key.replace(/\\n/g, '\n')
  }
  return parsed
}

const account = parseServiceAccount()
if (!account) {
  console.log(
    'FIREBASE_SERVICE_ACCOUNT is not set — skipping reminders. See SETUP.md.',
  )
  process.exit(0)
}

initializeApp({ credential: cert(account) })
const auth = getAuth()
const db = getFirestore()

async function sendEmail({ to, subject, html, text }) {
  if (DRY_RUN) {
    console.log(`[dry-run] would email ${to}: ${subject}`)
    return false
  }
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${RESEND_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ from: FROM, to: [to], subject, html, text }),
  })
  if (!response.ok) {
    const body = await response.text()
    throw new Error(`Resend ${response.status}: ${body}`)
  }
  return true
}

const { sent, users } = await runReminders({ auth, db, sendEmail, appUrl: APP_URL })
console.log(
  `done: ${sent} reminder(s) sent${DRY_RUN ? ' (dry run)' : ''} for ${users} user(s)`,
)

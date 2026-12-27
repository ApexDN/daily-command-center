/**
 * Vercel function: same reminder engine as the GitHub Actions job, triggered
 * by an external cron (every 5 minutes) because GitHub's schedule proved
 * unreliable for this repository (zero scheduled runs).
 *
 * Auth: header `x-cron-secret` must match the CRON_SECRET env var.
 * Env: FIREBASE_SERVICE_ACCOUNT, RESEND_API_KEY, CRON_SECRET,
 *      optional REMINDER_FROM / APP_URL.
 */
import { cert, getApps, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'
import { runReminders } from '../scripts/reminder-core.mjs'

const APP_URL =
  process.env.APP_URL || 'https://meraki-six-phi.vercel.app/'
const FROM = process.env.REMINDER_FROM || 'Meraki <onboarding@resend.dev>'

function admin() {
  if (getApps().length === 0) {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT
    if (!raw) throw new Error('FIREBASE_SERVICE_ACCOUNT is not set')
    const parsed = JSON.parse(raw)
    if (typeof parsed.private_key === 'string') {
      parsed.private_key = parsed.private_key.replace(/\\n/g, '\n')
    }
    initializeApp({ credential: cert(parsed) })
  }
  return { auth: getAuth(), db: getFirestore() }
}

async function sendEmail({ to, subject, html, text }) {
  const key = process.env.RESEND_API_KEY || ''
  if (!key) {
    console.log(`[dry-run] would email ${to}: ${subject}`)
    return false
  }
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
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

export default async function handler(req, res) {
  // Accept the secret as a header (Apps Script / cron services), as a
  // ?key= query param (UptimeRobot free monitors cannot send headers), or
  // as `Authorization: Bearer <CRON_SECRET>` (what Vercel Cron sends when
  // the CRON_SECRET env var is set).
  let queryKey = null
  try {
    queryKey = new URL(req.url, 'https://meraki-six-phi.vercel.app').searchParams.get(
      'key',
    )
  } catch {
    queryKey = null
  }
  const bearer =
    typeof req.headers.authorization === 'string' &&
    req.headers.authorization.startsWith('Bearer ')
      ? req.headers.authorization.slice('Bearer '.length)
      : null
  const secret = req.headers['x-cron-secret'] || bearer || queryKey
  if (!process.env.CRON_SECRET || secret !== process.env.CRON_SECRET) {
    return res.status(401).json({ error: 'unauthorized' })
  }
  const startedAt = Date.now()
  try {
    const { auth, db } = admin()
    const result = await runReminders({ auth, db, sendEmail, appUrl: APP_URL })
    // Log every run: silent successes made failures invisible in the past.
    console.log(
      `[reminders] run ok users=${result.users} sent=${result.sent} in ${Date.now() - startedAt}ms`,
    )
    return res.status(200).json({ ok: true, ...result })
  } catch (error) {
    console.error('[reminders] failed', error)
    return res.status(500).json({ error: 'reminder run failed' })
  }
}

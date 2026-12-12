/**
 * Email reminder job.
 *
 * Runs outside the browser (GitHub Actions cron or any scheduler) and emails
 * the signed-in user when a calendar block is about to start.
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
import { FieldValue, getFirestore } from 'firebase-admin/firestore'

const APP_URL =
  process.env.APP_URL || 'https://apexdn.github.io/daily-command-center/'
const FROM = process.env.REMINDER_FROM || 'Meraki <onboarding@resend.dev>'
const RESEND_KEY = process.env.RESEND_API_KEY || ''
const DRY_RUN = !RESEND_KEY
const LATE_WINDOW_MS = 15 * 60 * 1000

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

const dateFormatter = (timeZone) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })

const timeFormatter = (timeZone) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function emailBody({ title, category, time, lead, timezone }) {
  const when = lead === 0 ? 'Starting now' : `In ${lead} minutes`
  return `
  <div style="background:#06080f;padding:28px 16px;font-family:ui-sans-serif,system-ui,-apple-system,'Segoe UI',sans-serif">
    <div style="max-width:460px;margin:0 auto;background:#0d1322;border:1px solid #1e293b;border-radius:16px;overflow:hidden">
      <div style="padding:18px 22px;border-bottom:1px solid #1e293b">
        <p style="margin:0;font-size:11px;letter-spacing:.22em;color:#64748b;text-transform:uppercase">Meraki</p>
        <p style="margin:6px 0 0;font-size:20px;font-weight:600;color:#e2e8f0">${when}</p>
      </div>
      <div style="padding:20px 22px">
        <p style="margin:0 0 6px;font-size:16px;font-weight:600;color:#f1f5f9">${escapeHtml(title)}</p>
        <p style="margin:0;font-size:13px;color:#94a3b8">
          <span style="color:#38bdf8;font-family:ui-monospace,SFMono-Regular,Menlo,monospace">${time}</span>
          · ${escapeHtml(category)} · ${escapeHtml(timezone)}
        </p>
        <a href="${APP_URL}" style="display:inline-block;margin-top:18px;padding:9px 14px;border-radius:9px;background:#2563eb;color:#fff;font-size:12px;text-decoration:none">Open Meraki</a>
      </div>
      <div style="padding:12px 22px;border-top:1px solid #1e293b;color:#475569;font-size:10px">
        Sent by Meraki because email reminders are on in your Settings.
      </div>
    </div>
  </div>`
}

async function sendEmail({ to, subject, html }) {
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
    body: JSON.stringify({ from: FROM, to: [to], subject, html }),
  })
  if (!response.ok) {
    const body = await response.text()
    throw new Error(`Resend ${response.status}: ${body}`)
  }
  return true
}

async function listUsers() {
  const users = []
  let page = await auth.listUsers(1000)
  users.push(...page.users)
  while (page.pageToken) {
    page = await auth.listUsers(1000, page.pageToken)
    users.push(...page.users)
  }
  return users
}

const now = new Date()
const users = await listUsers()
let sent = 0

for (const user of users) {
  const settingsSnap = await db
    .collection('users')
    .doc(user.uid)
    .collection('settings')
    .doc('main')
    .get()
  if (!settingsSnap.exists) continue

  const settings = settingsSnap.data()
  const email = (settings.reminderEmail || user.email || '').trim()
  if (!settings.remindersEnabled || !email) continue

  const timezone = settings.timezone || 'UTC'
  const leads = Array.isArray(settings.leadMinutes)
    ? settings.leadMinutes.map(Number).filter((value) => Number.isFinite(value))
    : [10, 0]

  const keyOf = dateFormatter(timezone)
  const today = keyOf.format(now)
  const tomorrow = keyOf.format(new Date(now.getTime() + 86_400_000))

  const blocksSnap = await db
    .collection('users')
    .doc(user.uid)
    .collection('blocks')
    .where('date', 'in', [today, tomorrow])
    .get()

  for (const blockDoc of blocksSnap.docs) {
    const block = blockDoc.data()
    if (!block.start || block.status === 'done' || block.status === 'skipped') {
      continue
    }
    const startMs = Date.parse(block.start)
    if (!Number.isFinite(startMs)) continue
    const endMs = Date.parse(block.end)
    if (Number.isFinite(endMs) && endMs < now.getTime() - 60_000) continue

    for (const lead of leads) {
      // A "10 minutes before" email is pointless after the block has started;
      // only the at-start reminder may arrive a little late.
      if (lead > 0 && now.getTime() >= startMs) continue
      const target = startMs - lead * 60_000
      const delta = now.getTime() - target
      if (delta < -30_000 || delta > LATE_WINDOW_MS) continue

      const sendRef = db
        .collection('users')
        .doc(user.uid)
        .collection('reminderSends')
        .doc(`${blockDoc.id}_${lead}`)
      const already = await sendRef.get()
      if (already.exists) continue

      const time = timeFormatter(timezone).format(new Date(startMs))
      const subject =
        lead === 0
          ? `Meraki · Starting now: ${block.title}`
          : `Meraki · In ${lead} min: ${block.title}`

      try {
        const delivered = await sendEmail({
          to: email,
          subject,
          html: emailBody({
            title: block.title,
            category: block.category || 'block',
            time,
            lead,
            timezone,
          }),
        })
        if (delivered) {
          await sendRef.set({
            blockId: blockDoc.id,
            lead,
            email,
            sentAt: FieldValue.serverTimestamp(),
          })
          sent += 1
          console.log(`sent ${subject} -> ${email}`)
        }
      } catch (error) {
        console.error(`failed ${sendRef.path}`, error)
      }
    }
  }
}

console.log(
  `done: ${sent} reminder(s) sent${DRY_RUN ? ' (dry run)' : ''} for ${users.length} user(s)`,
)

/**
 * Shared reminder engine used by scripts/send-reminders.mjs (GitHub Actions)
 * and api/reminders.js (Vercel function triggered by an external cron).
 *
 * Covers, per user with reminders enabled in Firestore settings:
 *  - every calendar block (manual, meal and gym routines) at each lead time
 *  - every scheduled task whose title differs from its block's title
 *  - a daily 08:00 digest of open tasks that have no scheduled time
 *
 * Sends are deduplicated in `users/{uid}/reminderSends/{id}_{lead}`.
 */
import { FieldValue } from 'firebase-admin/firestore'

const LATE_WINDOW_MS = 15 * 60 * 1000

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

function shell({ kicker, heading, body }) {
  return `
  <div style="background:#06080f;padding:28px 16px;font-family:ui-sans-serif,system-ui,-apple-system,'Segoe UI',sans-serif">
    <div style="max-width:460px;margin:0 auto;background:#0d1322;border:1px solid #1e293b;border-radius:16px;overflow:hidden">
      <div style="padding:18px 22px;border-bottom:1px solid #1e293b">
        <p style="margin:0;font-size:11px;letter-spacing:.22em;color:#64748b;text-transform:uppercase">Meraki · ${escapeHtml(kicker)}</p>
        <p style="margin:6px 0 0;font-size:20px;font-weight:600;color:#e2e8f0">${escapeHtml(heading)}</p>
      </div>
      <div style="padding:20px 22px">${body}</div>
      <div style="padding:12px 22px;border-top:1px solid #1e293b;color:#475569;font-size:10px">
        Sent by Meraki because email reminders are on in your Settings.
      </div>
    </div>
  </div>`
}

function timedBody({ title, meta, appUrl }) {
  return `
        <p style="margin:0 0 6px;font-size:16px;font-weight:600;color:#f1f5f9">${escapeHtml(title)}</p>
        <p style="margin:0;font-size:13px;color:#94a3b8">${meta}</p>
        <a href="${appUrl}" style="display:inline-block;margin-top:18px;padding:9px 14px;border-radius:9px;background:#2563eb;color:#fff;font-size:12px;text-decoration:none">Open Meraki</a>`
}

function blockEmail({ block, lead, timezone, appUrl }) {
  const when = lead === 0 ? 'Starting now' : `In ${lead} minutes`
  const time = timeFormatter(timezone).format(new Date(Date.parse(block.start)))
  const meta =
    `<span style="color:#38bdf8;font-family:ui-monospace,SFMono-Regular,Menlo,monospace">${time}</span>` +
    ` · ${escapeHtml(block.category || 'block')} · ${escapeHtml(timezone)}`
  return {
    subject:
      lead === 0
        ? `Meraki · Starting now: ${block.title}`
        : `Meraki · In ${lead} min: ${block.title}`,
    html: shell({
      kicker: 'Calendar',
      heading: when,
      body: timedBody({ title: block.title, meta, appUrl }),
    }),
  }
}

function taskEmail({ todo, block, lead, timezone, appUrl }) {
  const when = lead === 0 ? 'Starting now' : `In ${lead} minutes`
  const time = timeFormatter(timezone).format(new Date(Date.parse(block.start)))
  const meta =
    `<span style="color:#38bdf8;font-family:ui-monospace,SFMono-Regular,Menlo,monospace">${time}</span>` +
    ` · task · ${escapeHtml(timezone)}`
  return {
    subject:
      lead === 0
        ? `Meraki task · Starting now: ${todo.title}`
        : `Meraki task · In ${lead} min: ${todo.title}`,
    html: shell({
      kicker: 'Task',
      heading: when,
      body: timedBody({ title: todo.title, meta, appUrl }),
    }),
  }
}

function digestEmail({ titles, timezone, appUrl }) {
  const items = titles
    .map(
      (title) =>
        `<li style="margin:0 0 6px;font-size:14px;color:#e2e8f0">${escapeHtml(title)}</li>`,
    )
    .join('')
  return {
    subject: `Meraki · Today's tasks (${titles.length})`,
    html: shell({
      kicker: 'Daily tasks',
      heading: 'Open tasks with no scheduled time',
      body: `
        <ul style="margin:0;padding-left:18px">${items}</ul>
        <p style="margin:14px 0 0;font-size:12px;color:#94a3b8">${escapeHtml(timezone)} — drag a task onto the calendar in Meraki to get per-task reminders at its start time.</p>
        <a href="${appUrl}" style="display:inline-block;margin-top:14px;padding:9px 14px;border-radius:9px;background:#2563eb;color:#fff;font-size:12px;text-decoration:none">Open Meraki</a>`,
    }),
  }
}

/** Leads whose send window includes `nowMs` for a block starting at `startMs`. */
function dueLeads({ startMs, leads, nowMs }) {
  const due = []
  for (const lead of leads) {
    // A "10 minutes before" email is pointless after the block has started;
    // only the at-start reminder may arrive a little late.
    if (lead > 0 && nowMs >= startMs) continue
    const target = startMs - lead * 60_000
    const delta = nowMs - target
    if (delta < -30_000 || delta > LATE_WINDOW_MS) continue
    due.push(lead)
  }
  return due
}

async function listUsers(auth) {
  const users = []
  let page = await auth.listUsers(1000)
  users.push(...page.users)
  while (page.pageToken) {
    page = await auth.listUsers(1000, page.pageToken)
    users.push(...page.users)
  }
  return users
}

export async function runReminders({ auth, db, sendEmail, appUrl }) {
  const now = new Date()
  const nowMs = now.getTime()
  const users = await listUsers(auth)
  let sent = 0
  const details = []

  const deliver = async ({ uid, dedupeId, email, subject, html }) => {
    const sendRef = db
      .collection('users')
      .doc(uid)
      .collection('reminderSends')
      .doc(dedupeId)
    const already = await sendRef.get()
    if (already.exists) return false
    try {
      const delivered = await sendEmail({ to: email, subject, html })
      if (delivered) {
        await sendRef.set({
          dedupeId,
          email,
          sentAt: FieldValue.serverTimestamp(),
        })
        sent += 1
        details.push(`${subject} -> ${email}`)
        console.log(`sent ${subject} -> ${email}`)
      }
      return delivered
    } catch (error) {
      console.error(`failed ${sendRef.path}`, error)
      return false
    }
  }

  for (const user of users) {
    const userRef = db.collection('users').doc(user.uid)
    const settingsSnap = await userRef.collection('settings').doc('main').get()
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
    const tomorrow = keyOf.format(new Date(nowMs + 86_400_000))

    const blocksSnap = await userRef
      .collection('blocks')
      .where('date', 'in', [today, tomorrow])
      .get()

    const blockById = new Map()
    for (const blockDoc of blocksSnap.docs) {
      const block = blockDoc.data()
      blockById.set(blockDoc.id, block)
      if (!block.start || block.status === 'done' || block.status === 'skipped') {
        continue
      }
      const startMs = Date.parse(block.start)
      if (!Number.isFinite(startMs)) continue
      const endMs = Date.parse(block.end)
      if (Number.isFinite(endMs) && endMs < nowMs - 60_000) continue

      for (const lead of dueLeads({ startMs, leads, nowMs })) {
        const { subject, html } = blockEmail({ block, lead, timezone, appUrl })
        await deliver({
          uid: user.uid,
          dedupeId: `${blockDoc.id}_${lead}`,
          email,
          subject,
          html,
        })
      }
    }

    // Tasks: scheduled ones get their own email at their block's leads
    // (unless the block carries the same title), unscheduled ones are
    // collected for the morning digest below.
    const todosSnap = await userRef.collection('todos').get()
    const unscheduledTitles = []
    for (const todoDoc of todosSnap.docs) {
      const todo = todoDoc.data()
      if (todo.doneAt || !todo.title) continue
      if (!todo.blockId) {
        unscheduledTitles.push(todo.title)
        continue
      }
      const block = blockById.get(todo.blockId)
      if (!block || !block.start) continue
      if (block.status === 'done' || block.status === 'skipped') continue
      if (String(todo.title).trim().toLowerCase() === String(block.title || '').trim().toLowerCase()) {
        continue
      }
      const startMs = Date.parse(block.start)
      if (!Number.isFinite(startMs)) continue
      for (const lead of dueLeads({ startMs, leads, nowMs })) {
        const { subject, html } = taskEmail({ todo, block, lead, timezone, appUrl })
        await deliver({
          uid: user.uid,
          dedupeId: `todo-${todoDoc.id}_${lead}`,
          email,
          subject,
          html,
        })
      }
    }

    if (unscheduledTitles.length > 0) {
      const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: timezone,
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).formatToParts(now)
      const hour = Number(parts.find((part) => part.type === 'hour')?.value ?? -1)
      const minute = Number(parts.find((part) => part.type === 'minute')?.value ?? 99)
      if (hour === 8 && minute <= 14) {
        const { subject, html } = digestEmail({
          titles: unscheduledTitles,
          timezone,
          appUrl,
        })
        await deliver({
          uid: user.uid,
          dedupeId: `digest_${today}`,
          email,
          subject,
          html,
        })
      }
    }
  }

  return { sent, users: users.length, details }
}

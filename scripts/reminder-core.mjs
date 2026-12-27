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

function shell(body, preheader = '') {
  return `
  <div style="background:#0d0303;padding:28px 16px;font-family:ui-sans-serif,system-ui,-apple-system,'Segoe UI',sans-serif">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#0d0303">${escapeHtml(preheader)}</div>
    <div style="max-width:460px;margin:0 auto;background:#150606;border:1px solid #3a1d22;border-radius:16px;padding:22px">
      ${body}
    </div>
  </div>`
}

// Minimal by design: Meraki + title + time + category. Nothing else.
// Every email carries a plain-text alternative: HTML-only mail is a
// classic spam-filter trigger and hurts inbox placement.
function timedEmail({ title, time, category, appUrl }) {
  return {
    subject: `Meraki · ${title}`,
    text: `Meraki\n\n${title}\n${time} · ${category}${appUrl ? `\n\nOpen Meraki: ${appUrl}` : ''}`,
    html: shell(
      `
        <p style="margin:0;font-size:11px;letter-spacing:.22em;color:#64748b;text-transform:uppercase">Meraki</p>
        <p style="margin:8px 0 0;font-size:18px;font-weight:600;color:#f1f5f9">${escapeHtml(title)}</p>
        <p style="margin:6px 0 0;font-size:13px;color:#94a3b8"><span style="color:#bbef1f;font-family:ui-monospace,SFMono-Regular,Menlo,monospace">${time}</span> · ${escapeHtml(category)}</p>`,
      `${time} · ${category}`,
    ),
  }
}

function blockEmail({ block, timezone, appUrl }) {
  const time = timeFormatter(timezone).format(new Date(Date.parse(block.start)))
  return timedEmail({
    title: block.title,
    time,
    category: block.category || 'block',
    appUrl,
  })
}

function taskEmail({ todo, block, timezone, appUrl }) {
  const time = timeFormatter(timezone).format(new Date(Date.parse(block.start)))
  return timedEmail({
    title: todo.title,
    time,
    category: block.category || 'task',
    appUrl,
  })
}

function digestEmail({ titles, appUrl }) {
  const items = titles
    .map(
      (title) =>
        `<li style="margin:0 0 6px;font-size:14px;color:#e2e8f0">${escapeHtml(title)}</li>`,
    )
    .join('')
  return {
    subject: `Meraki · Today's tasks`,
    text: `Meraki\n\nToday's tasks\n${titles.map((title) => `- ${title}`).join('\n')}${appUrl ? `\n\nOpen Meraki: ${appUrl}` : ''}`,
    html: shell(
      `
        <p style="margin:0;font-size:11px;letter-spacing:.22em;color:#64748b;text-transform:uppercase">Meraki</p>
        <p style="margin:8px 0 0;font-size:18px;font-weight:600;color:#f1f5f9">Today's tasks</p>
        <ul style="margin:14px 0 0;padding-left:18px">${items}</ul>`,
      titles.slice(0, 2).join(' · '),
    ),
  }
}

function freeEmail({ nextBlock, timezone, appUrl }) {
  const time = timeFormatter(timezone).format(new Date(Date.parse(nextBlock.start)))
  return {
    subject: `Meraki · Free time`,
    text: `Meraki\n\nYou are free now\nNext: ${nextBlock.title} · ${time}${appUrl ? `\n\nOpen Meraki: ${appUrl}` : ''}`,
    html: shell(
      `
        <p style="margin:0;font-size:11px;letter-spacing:.22em;color:#64748b;text-transform:uppercase">Meraki</p>
        <p style="margin:8px 0 0;font-size:18px;font-weight:600;color:#f1f5f9">You are free now</p>
        <p style="margin:6px 0 0;font-size:13px;color:#94a3b8">Next: ${escapeHtml(nextBlock.title)} · <span style="color:#bbef1f;font-family:ui-monospace,SFMono-Regular,Menlo,monospace">${time}</span></p>`,
      `Next: ${nextBlock.title} at ${time}`,
    ),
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

  const deliver = async ({ uid, dedupeId, email, subject, html, text }) => {
    const sendRef = db
      .collection('users')
      .doc(uid)
      .collection('reminderSends')
      .doc(dedupeId)
    const already = await sendRef.get()
    if (already.exists) return false
    try {
      const delivered = await sendEmail({ to: email, subject, html, text })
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
    if (!settings.remindersEnabled || !email) {
      console.log(
        `[reminders] skip uid=${user.uid} enabled=${settings.remindersEnabled ?? false} emailSet=${Boolean(email)}`,
      )
      continue
    }

    const timezone = settings.timezone || 'UTC'
    const leads = Array.isArray(settings.leadMinutes)
      ? settings.leadMinutes.map(Number).filter((value) => Number.isFinite(value))
      : [10, 0]
    console.log(
      `[reminders] user uid=${user.uid} tz=${timezone} leads=${leads.join(',')}`,
    )

    const keyOf = dateFormatter(timezone)
    const today = keyOf.format(now)
    const tomorrow = keyOf.format(new Date(nowMs + 86_400_000))

    const localParts = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now)
    const localHour = Number(
      localParts.find((part) => part.type === 'hour')?.value ?? -1,
    )
    const localMinute = Number(
      localParts.find((part) => part.type === 'minute')?.value ?? 99,
    )

    const blocksSnap = await userRef
      .collection('blocks')
      .where('date', 'in', [today, tomorrow])
      .get()
    console.log(
      `[reminders] uid=${user.uid} window=${today}..${tomorrow} blocks=${blocksSnap.size}`,
    )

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
        const { subject, html, text } = blockEmail({ block, timezone, appUrl })
        await deliver({
          uid: user.uid,
          dedupeId: `${blockDoc.id}_${lead}`,
          email,
          subject,
          html,
          text,
        })
      }
    }

    // Free-time email: a block just ended (or it's morning before the
    // first block) and the next block today is at least 15 minutes away.
    // Sent once per gap, deduplicated by the next block's id.
    const todayBlocks = blocksSnap.docs
      .map((doc) => ({ id: doc.id, ...doc.data() }))
      .filter(
        (block) =>
          block.date === today &&
          block.start &&
          block.status !== 'done' &&
          block.status !== 'skipped',
      )
      .map((block) => ({
        ...block,
        startMs: Date.parse(block.start),
        endMs: Date.parse(block.end),
      }))
      .filter((block) => Number.isFinite(block.startMs))
      .sort((a, b) => a.startMs - b.startMs)
    const runningNow = todayBlocks.some(
      (block) => block.startMs <= nowMs && Number.isFinite(block.endMs) && block.endMs > nowMs,
    )
    const nextToday = todayBlocks.find((block) => block.startMs > nowMs)
    if (nextToday && !runningNow && nextToday.startMs - nowMs >= 60_000) {
      const prevEnded = [...todayBlocks]
        .reverse()
        .find((block) => Number.isFinite(block.endMs) && block.endMs <= nowMs)
      const gapOk = prevEnded
        ? nextToday.startMs - prevEnded.endMs >= 15 * 60_000
        : localHour >= 8 && nextToday.startMs - nowMs >= 15 * 60_000
      if (gapOk) {
        const { subject, html, text } = freeEmail({ nextBlock: nextToday, timezone, appUrl })
        await deliver({
          uid: user.uid,
          dedupeId: `free_${nextToday.id}`,
          email,
          subject,
          html,
          text,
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
        const { subject, html, text } = taskEmail({ todo, block, timezone, appUrl })
        await deliver({
          uid: user.uid,
          dedupeId: `todo-${todoDoc.id}_${lead}`,
          email,
          subject,
          html,
          text,
        })
      }
    }

    if (unscheduledTitles.length > 0) {
      if (localHour === 8 && localMinute <= 14) {
        const { subject, html, text } = digestEmail({
          titles: unscheduledTitles,
          appUrl,
        })
        await deliver({
          uid: user.uid,
          dedupeId: `digest_${today}`,
          email,
          subject,
          html,
          text,
        })
      }
    }
  }

  return { sent, users: users.length, details }
}

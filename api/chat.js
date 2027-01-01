/**
 * Vercel serverless endpoint for Meraki AI chat.
 *
 * POST /api/chat  { messages: [{role, text}], context: {...} }
 * -> 200 { reply: string, actions: ChatAction[] }
 *
 * The Gemini API key lives ONLY here (server env GEMINI_API_KEY) — it is
 * never shipped in the Vite bundle. The model proposes structured actions;
 * the client executes them through the same Zustand/Firestore store that
 * manual taps use, so nothing writes to a user's data from the server.
 *
 * Auth: when the client sends a Firebase ID token (signed-in users do),
 * it must verify. Local-mode users send no token and are allowed through —
 * this is a single-owner personal app; set a strong GEMINI_API_KEY quota
 * in Google AI Studio to bound abuse.
 *
 * Also runnable in local dev: vite.config.ts mounts handleChatRequest()
 * at /api/chat, reading GEMINI_API_KEY from .env.local (server-side only).
 */
import { cert, getApps, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'

// Model names get retired over time (a retired name returns 404 from
// Google). Google's own 404 messages for this key recommend
// gemini-3.5-flash-lite (fastest) and gemini-3.8-flash; the rolling
// `gemini-flash-latest` alias works too but is often overloaded (503s).
// Try candidates in order and cache whichever answers first.
function modelCandidates() {
  const list = [
    process.env.GEMINI_MODEL,
    // Observed live 2026-12-26: this preview lite answered in ~0.7s while
    // flash-latest/3.8-flash timed out under demand. Fastest first.
    'gemini-3.1-flash-lite-preview',
    'gemini-3.5-flash-lite',
    'gemini-flash-latest',
    'gemini-3.8-flash',
    'gemini-2.5-flash',
  ]
  return [...new Set(list.filter(Boolean))]
}

let discoveredModel = null
/** Last model that answered successfully — tried first next time (warm instances stay fast). */
let preferredModel = null

/** Ask Google which flash models this key can actually use (fallback). */
async function discoverModel(apiKey) {
  if (discoveredModel) return discoveredModel
  try {
    const response = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models?pageSize=100',
      { headers: { 'x-goog-api-key': apiKey } },
    )
    if (!response.ok) return null
    const data = await response.json()
    const usable = (data?.models ?? []).filter((model) =>
      (model.supportedGenerationMethods ?? []).includes('generateContent'),
    )
    const pick =
      usable.find((model) => /3\..*flash-lite/i.test(model.name)) ??
      usable.find((model) => /flash-lite/i.test(model.name)) ??
      usable.find((model) => /3\..*flash/i.test(model.name)) ??
      usable.find(
        (model) =>
          /flash/i.test(model.name) &&
          !/tts|image|embedding|thinking|preview/i.test(model.name),
      ) ??
      usable.find((model) => /flash/i.test(model.name))
    if (pick?.name) {
      discoveredModel = pick.name.replace(/^models\//, '')
      console.log(`[chat] discovered usable model: ${discoveredModel}`)
      return discoveredModel
    }
  } catch (error) {
    console.warn('[chat] model discovery failed', error)
  }
  return null
}

function googleErrorDetail(status, text) {
  try {
    return JSON.parse(text)?.error?.message || text.slice(0, 300)
  } catch {
    return `HTTP ${status}: ${text.slice(0, 300)}`
  }
}

/**
 * Small models often return the right action fields but omit "type"
 * (e.g. {"title":"Meeting with Luu","date":"2026-12-27","time":"13:30"}).
 * Infer the type from the fields + which collection the id belongs to.
 */
function inferActionType(action, context, reply) {
  if (action?.type && ACTION_TYPES.includes(action.type)) return action.type
  if (!action || typeof action !== 'object') return null
  const id = action.id || action.todoId || action.templateId
  const hasTiming = Boolean(action.start || (action.date && action.time))
  const inList = (list) =>
    Array.isArray(list) && id && list.some((item) => item?.id === id)
  const replyText = `${reply ?? ''} ${action.title ?? action.name ?? ''}`.toLowerCase()

  if (
    action.businessName ||
    action.leadId ||
    action.outcome ||
    action.nextFollowUpDate ||
    inList(context?.leads)
  ) {
    if (action.outcome) return 'log_lead_call'
    if (action.nextFollowUpDate && id && !action.businessName) return 'schedule_lead_callback'
    if (action.businessName && !id) return 'create_lead'
    if (id) return 'update_lead'
    return 'create_lead'
  }
  if (action.splitName || (action.exercises && action.weekday != null)) {
    return 'create_workout_template'
  }
  if (action.calories != null || action.protein != null) return 'create_meal_template'
  if (action.kg != null) return 'log_weight'
  if (action.setKey) return 'toggle_set'
  if (action.templateId && action.date) return 'toggle_meal'
  if ((action.title || action.text) && hasTiming) return 'create_block'
  if ((action.title || action.text) && !id) return 'create_todo'
  if (id && hasTiming) {
    return inList(context?.todos) ? 'schedule_todo' : 'update_block'
  }
  if (id && (action.status || action.notes)) return 'update_block'
  if (id) {
    const isTodo = inList(context?.todos)
    const isMeal = inList(context?.mealTemplates)
    const isWorkout = inList(context?.workoutTemplates)
    if (/done|complete|marked|finished/.test(replyText)) {
      return isTodo ? 'toggle_todo' : 'toggle_block_done'
    }
    if (isTodo) return 'delete_todo'
    if (isMeal) return 'delete_meal_template'
    if (isWorkout) return 'delete_workout_template'
    return 'delete_block'
  }
  if (action.date && action.text) return 'set_note'
  return null
}

/** Drop actions missing their required fields instead of passing junk to the client. */
function isUsableAction(action) {
  const hasTiming = Boolean(action.start || (action.date && action.time))
  switch (action.type) {
    case 'create_block':
      return Boolean((action.title || action.text) && hasTiming)
    case 'create_todo':
      return Boolean(action.title || action.text)
    case 'schedule_todo':
      return Boolean((action.id || action.todoId) && hasTiming)
    case 'auto_schedule_todo':
    case 'delete_todo':
    case 'toggle_todo':
    case 'unschedule_todo':
      return Boolean(action.id || action.todoId)
    case 'update_block':
    case 'move_block':
    case 'delete_block':
    case 'toggle_block_done':
      return Boolean(action.id)
    case 'create_meal_template':
      return Boolean(action.name || action.title)
    case 'delete_meal_template':
    case 'delete_workout_template':
      return Boolean(action.id || action.templateId)
    case 'create_workout_template':
      return Boolean(
        (action.splitName || action.title) &&
          typeof (action.weekday ?? action.weekDay) === 'number',
      )
    case 'toggle_meal':
      return Boolean((action.templateId || action.id) && action.date)
    case 'toggle_set':
      return Boolean(action.templateId && action.date && action.setKey)
    case 'log_weight':
      return action.kg != null && Boolean(action.date)
    case 'set_note':
      return Boolean(action.date)
    case 'create_lead':
      return Boolean(action.businessName || action.title || action.name)
    case 'update_lead':
    case 'delete_lead':
      return Boolean(action.id || action.leadId || action.businessName || action.title)
    case 'log_lead_call':
      return Boolean(action.id || action.leadId || action.businessName || action.title)
    case 'schedule_lead_callback':
      return Boolean(
        (action.id || action.leadId || action.businessName || action.title) &&
          (action.date || action.nextFollowUpDate),
      )
    case 'clear_chat':
      return true
    default:
      return false
  }
}


const ACTION_TYPES = [
  'create_block',
  'create_todo',
  'schedule_todo',
  'auto_schedule_todo',
  'update_block',
  'move_block',
  'delete_block',
  'delete_todo',
  'unschedule_todo',
  'toggle_block_done',
  'toggle_todo',
  'create_meal_template',
  'delete_meal_template',
  'create_workout_template',
  'delete_workout_template',
  'toggle_meal',
  'toggle_set',
  'log_weight',
  'set_note',
  'clear_chat',
  'create_lead',
  'update_lead',
  'delete_lead',
  'log_lead_call',
  'schedule_lead_callback',
]

function systemPrompt(context) {
  return [
    'CRITICAL RULE — READ FIRST: Whenever the user asks you to create, add, schedule, move, delete, complete or arrange anything, your "actions" list MUST contain the matching action object(s). An empty actions list is WRONG for any request to change something. Never write "I created/moved/deleted/done" in the reply unless that action is in the list. Empty actions are only for pure questions.',
    'You are Meraki, a personal daily command center assistant inside the owner\'s own app.',
    'You can talk naturally AND you can act: return structured actions that the app executes exactly like the owner tapping buttons themselves (create, move, delete, complete, schedule).',
    '',
    'Reply rules:',
    '- "reply" is 1-2 SHORT plain sentences (max 30 words total) in a friendly tone. It will be READ ALOUD by text-to-speech, so no markdown, no lists, no URLs. Shorter replies are spoken much sooner.',
    '- Always mention what you changed (or are about to change) in the reply.',
    '- Dates: use context.today as day 0. "tomorrow" = today + 1 day, etc. Weekdays: 0=Sunday .. 6=Saturday.',
    '- Default durations when the user does not say: meeting 60 min, call 30 min, anything else 30 min. Times in 24h "HH:mm", dates "yyyy-MM-dd".',
    '- Example: user says "tomorrow 1:30 I have a meeting with Luu" -> return create_block {title:"Meeting with Luu", date: tomorrow, time:"13:30", durationMin:60, category:"call", alsoTodo:true} and reply "Done, I created tomorrow 1:30 PM meeting with Luu."',
    '- CRITICAL: if the user asks to create/add/schedule/move/delete/complete anything, "actions" MUST contain that action — never an empty list. Only return empty actions for pure questions or conversation with nothing to change. Never say "I created/moved/deleted..." in the reply unless that action is in the list.',
    '- create_block fields are exactly: title, date, time, durationMin, category, alsoTodo. NEVER put weekday on a create_block (weekday is only for workout templates). Every create_block MUST include title, date AND time, or the app cannot save it.',
    '- Every action object MUST start with its "type" field, exactly like: {"type":"create_block","title":"...","date":"...","time":"..."} or {"type":"delete_todo","id":"..."}. An action without "type" will be discarded.',
    '',
    'Action rules:',
    '- Only use ids that exist in the context below. Never invent an id.',
    '- For create_block of a meeting/task the user wants remembered as a task too, set alsoTodo:true.',
    '- Delete means delete: use delete_block / delete_todo with the exact id. If the user\'s words could match several items, do NOT delete any; ask which one in the reply and return no action for it.',
    '- You may return several actions in one reply (e.g. create one block and move a conflicting one). Max 10.',
    '',
    'Conflict / decision rules:',
    '- Before creating anything at a time, check context.blocks for overlaps.',
    '- If something clashes, decide which is more valuable using: deadlines, task priority (1=high), category, how many people are involved, and whether it can be done later. Keep the more valuable one at the requested time and move the other to the next free slot with an update_block action.',
    '- Then explain the decision in one sentence, e.g. "Your group project meeting is worth more than the call, so I kept the meeting and moved the call to 3:30."',
    '- When the user asks you to decide between two things at the same time, recommend the more valuable one, apply that arrangement, and say why. Never delete the losing item unless the user explicitly said to delete it.',
    '',
    'Allowed action types (field names exactly as shown):',
    '- create_block {title, date, time, durationMin?, category?: project|gym|meal|call|personal, notes?, alsoTodo?, priority?}',
    '- create_todo {title, date?, time?, priority?: 1|2|3, estimateMin?}',
    '- schedule_todo {id, date, time, durationMin?} | auto_schedule_todo {id}',
    '- update_block / move_block {id, title?, date?, time?, durationMin?, category?, notes?, status?: scheduled|done|skipped}',
    '- delete_block {id} | delete_todo {id} | unschedule_todo {id}',
    '- toggle_block_done {id} | toggle_todo {id}',
    '- create_meal_template {name, time, calories, protein, items} | delete_meal_template {id}',
    '- create_workout_template {splitName, weekday, start:"HH:mm", durationMin, exercises:[{name,sets,reps}]} | delete_workout_template {id}',
    '- toggle_meal {templateId, date} | toggle_set {templateId, date, setKey:"<exerciseId>:<setNumber>"}',
    '- log_weight {kg, date} | set_note {date, text} | clear_chat {}',
    '- create_lead {businessName, businessType?, phone?, address?, area?, mapsUrl?, hasWebsite?: yes|no|unknown, websiteUrl?, notes?, nextFollowUpDate?, nextFollowUpTime?}',
    '- update_lead {id (lead id from context.leads), status?: new|called|interested|callback|won|lost|no_answer|not_reachable, phone?, notes?, hasWebsite?}',
    '- delete_lead {id}',
    '- log_lead_call {id (lead id), outcome: called|interested|callback|won|lost|no_answer, note?, nextFollowUpDate?, nextFollowUpTime?} — use when user reports a call result, e.g. "I called Raja Stores, call back after Jan 15" -> log_lead_call with outcome "callback", nextFollowUpDate Jan 15. The app automatically creates a Meraki task + calendar block for that date labelled from LeadPilot.',
    '- schedule_lead_callback {id (lead id), date, time?, note?} | create_lead with nextFollowUpDate also schedules the Meraki callback task automatically.',
    '- Leads are freelance prospects tracked in the companion LeadPilot web app (same account, shared data). context.leads lists them with ids, status and nextFollowUpDate. When the user asks "who do I call back today?" answer from context.leads (nextFollowUpDate <= today, status callback) in your short spoken reply.',
    '- Example: user says "Raja Stores said call back after Jan 15" -> return log_lead_call {id: <Raja lead id from context.leads>, outcome:"callback", nextFollowUpDate:"<Jan 15 yyyy-MM-dd>"} (add nextFollowUpTime only if said). Do NOT also create a separate create_block for it — log_lead_call/schedule creates the Meraki task itself.',
    '',
    'Context (now / today / timezone / blocks / todos / mealTemplates / workoutTemplates / notes / leads):',
    JSON.stringify(context ?? {}).slice(0, 12000),
  ].join('\n')
}


function parseModelJson(text) {
  const cleaned = text.replace(/```(?:json)?/gi, '').trim()
  try {
    return JSON.parse(cleaned)
  } catch {
    const start = cleaned.indexOf('{')
    const end = cleaned.lastIndexOf('}')
    if (start >= 0 && end > start) return JSON.parse(cleaned.slice(start, end + 1))
    throw new Error('Model did not return JSON')
  }
}

async function verifyToken(token) {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT
  if (!raw) return true // No Firebase admin configured: nothing to verify against.
  if (getApps().length === 0) {
    const parsed = JSON.parse(raw)
    if (typeof parsed.private_key === 'string') {
      parsed.private_key = parsed.private_key.replace(/\\n/g, '\n')
    }
    initializeApp({ credential: cert(parsed) })
  }
  await getAuth().verifyIdToken(token)
  return true
}

/**
 * Pure request handler shared by Vercel and the Vite dev middleware.
 * @returns {Promise<{status:number, json:object}>}
 */
export async function handleChatRequest(body, authHeader) {
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) {
    return {
      status: 503,
      json: {
        error:
          'AI is not configured yet. Add GEMINI_API_KEY on the server (Vercel env vars, or .env.local for local dev), then redeploy.',
      },
    }
  }

  const messages = Array.isArray(body?.messages) ? body.messages : []
  const history = messages
    .filter((m) => m && typeof m.text === 'string' && m.text.trim())
    .slice(-12)
  if (history.length === 0) {
    return { status: 400, json: { error: 'No message sent.' } }
  }

  const token =
    typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
      ? authHeader.slice('Bearer '.length)
      : null
  if (token) {
    try {
      await verifyToken(token)
    } catch {
      return { status: 401, json: { error: 'Your sign-in expired. Sign in again and retry.' } }
    }
  }

  const conversation = history
    .map((m) => `${m.role === 'assistant' ? 'Meraki' : 'User'}: ${m.text}`)
    .join('\n')

  const makePayload = () => ({
    systemInstruction: { parts: [{ text: systemPrompt(body?.context) }] },
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: `Conversation so far:\n${conversation}\n\nRespond with JSON only: {"reply": string, "actions": [...]}. Reminder: if the user asked you to create, move, delete, schedule or complete anything, actions MUST include that action — never empty.`,
          },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.4,
      maxOutputTokens: 2048,
      // NOTE: no responseSchema here — with this wide optional-field schema
      // the 3.x flash models emit minimal junk actions like
      // {"type":"create_block","weekday":0}. JSON mode + the prompt format
      // works far better; parseModelJson + isUsableAction validate output.
      responseMimeType: 'application/json',
    },
  })

  // Race the fastest observed models in parallel: under Google demand
  // spikes a single model can 503 or hang for 10s+, and sequential
  // fallthrough stacks those waits. First success wins; losers abort.
  // If the whole race fails, walk the remaining candidates one by one,
  // then ask Google which models this key supports.
  let parsed = null
  let usedModel = null
  let lastStatus = 502
  const allCandidates = [
    ...new Set([preferredModel, ...modelCandidates(), discoveredModel].filter(Boolean)),
  ]
  const triedModels = new Set()

  const liveControllers = []
  async function attemptModel(model, timeoutMs) {
    triedModels.add(model)
    const startedAt = Date.now()
    const controller = new AbortController()
    liveControllers.push(controller)
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    let response
    try {
      response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify(makePayload()),
          signal: controller.signal,
        },
      )
    } catch (error) {
      clearTimeout(timer)
      if (error?.name === 'AbortError') {
        console.error(`[chat] Gemini ${model} timed out after ${timeoutMs / 1000}s`)
        const timeoutError = new Error('timeout')
        timeoutError.status = 504
        timeoutError.controller = controller
        throw timeoutError
      }
      throw error
    }
    clearTimeout(timer)
    if (!response.ok) {
      const detail = googleErrorDetail(
        response.status,
        await response.text().catch(() => ''),
      )
      console.error(`[chat] Gemini ${model} ${response.status}: ${detail}`)
      const httpError = new Error(detail)
      httpError.status = response.status
      httpError.controller = controller
      throw httpError
    }
    const data = await response.json()
    const text = (data?.candidates?.[0]?.content?.parts ?? [])
      .map((part) => part?.text ?? '')
      .join('')
    const result = parseModelJson(text)
    console.log(`[chat] model=${model} ok in ${Date.now() - startedAt}ms`)
    return { result, model, controller }
  }

  const raceModels = allCandidates.slice(0, 3)
  if (raceModels.length > 0) {
    const attempts = raceModels.map((model) => attemptModel(model, 12000))
    try {
      const winner = await Promise.any(attempts)
      parsed = winner.result
      usedModel = winner.model
      preferredModel = winner.model
      for (const controller of liveControllers) {
        if (controller !== winner.controller) {
          try { controller.abort() } catch { /* already done */ }
        }
      }
    } catch (raceError) {
      for (const error of raceError?.errors ?? []) {
        if (error?.status) lastStatus = error.status
        if (error?.controller) {
          try { error.controller.abort() } catch { /* already done */ }
        }
      }
      console.error('[chat] parallel race failed, falling back to sequential')
    }
  }

  for (const model of allCandidates.slice(3)) {
    if (parsed || triedModels.has(model)) continue
    try {
      const winner = await attemptModel(model, 10000)
      parsed = winner.result
      usedModel = winner.model
      preferredModel = winner.model
    } catch (error) {
      if (error?.status) lastStatus = error.status
      else if (error?.name !== 'AbortError') {
        console.error('[chat] Gemini fetch failed', error)
        return { status: 502, json: { error: 'Could not reach the AI service. Check your connection and try again.' } }
      }
    }
  }

  if (!parsed) {
    const discovered = await discoverModel(apiKey)
    if (discovered && !triedModels.has(discovered)) {
      try {
        const winner = await attemptModel(discovered, 12000)
        parsed = winner.result
        usedModel = winner.model
        preferredModel = winner.model
      } catch (error) {
        if (error?.status) lastStatus = error.status
      }
    }
  }

  if (!parsed) {
    return {
      status: 502,
      json: {
        error: `AI service error (${lastStatus}). The model may be unavailable for this API key — check GEMINI_MODEL in server settings.`,
      },
    }
  }

  const reply =
    typeof parsed?.reply === 'string' && parsed.reply.trim()
      ? parsed.reply.trim()
      : 'Done.'
  console.log('[chat] raw actions:', JSON.stringify(parsed?.actions ?? []).slice(0, 600))
  const actions = (Array.isArray(parsed?.actions) ? parsed.actions : [])
    .map((action) => ({
      ...action,
      type: inferActionType(action, body?.context, parsed?.reply),
    }))
    .filter((action) => action && ACTION_TYPES.includes(action.type) && isUsableAction(action))
    .slice(0, 10)

  return { status: 200, json: { reply, actions, model: usedModel } }
}

function readBody(req) {
  return new Promise((resolve) => {
    if (req.body && typeof req.body === 'object') {
      resolve(req.body)
      return
    }
    if (typeof req.body === 'string') {
      try {
        resolve(JSON.parse(req.body))
        return
      } catch {
        resolve({})
        return
      }
    }
    const chunks = []
    req.on('data', (chunk) => chunks.push(chunk))
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'))
      } catch {
        resolve({})
      }
    })
    req.on('error', () => resolve({}))
  })
}

/** LeadPilot (companion web app, same Firebase account) calls this same
 *  endpoint for its AI drawer. Allow only LeadPilot/localhost origins. */
function corsHeaders(req) {
  const origin = req.headers?.origin
  if (typeof origin !== 'string') return {}
  const allowed =
    /^https:\/\/leadpilot([\w-]*\.)?vercel\.app$/.test(origin) ||
    /^http:\/\/localhost(:\d+)?$/.test(origin) ||
    origin === 'https://meraki-six-phi.vercel.app'
  if (!allowed) return {}
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  }
}

/** Vercel / plain-Node adapter. */
export default async function handler(req, res) {
  const cors = corsHeaders(req)
  if (req.method === 'OPTIONS') {
    res.writeHead(Object.keys(cors).length ? 204 : 403, cors)
    res.end()
    return
  }
  if (req.method !== 'POST') {
    res.writeHead(405, { 'Content-Type': 'application/json', ...cors })
    res.end(JSON.stringify({ error: 'Method not allowed. Use POST.' }))
    return
  }
  const body = await readBody(req)
  const { status, json } = await handleChatRequest(body, req.headers?.authorization)
  res.writeHead(status, { 'Content-Type': 'application/json', ...cors })
  res.end(JSON.stringify(json))
}

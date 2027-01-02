import { useStore } from '../store/store'
import { CATEGORIES } from './types'
import type { Category, Lead, LeadStatus } from './types'
import { addMinutesIso, fromDateAndTime } from './time'
import { uid } from './utils'

/**
 * Structured actions the AI may request. The server (api/chat.js) only ever
 * *proposes* these; execution happens here on the client through the same
 * Zustand store functions a manual tap uses, so every change syncs to
 * Firestore exactly like a manual edit and participates in global undo.
 */
export interface ChatAction {
  type: string
  id?: string
  title?: string
  date?: string
  time?: string
  start?: string
  durationMin?: number
  duration?: number
  minutes?: number
  category?: string
  notes?: string
  status?: string
  priority?: number
  estimateMin?: number
  alsoTodo?: boolean
  text?: string
  name?: string
  calories?: number
  protein?: number
  items?: string
  splitName?: string
  weekday?: number
  weekDay?: number
  exercises?: Array<{ name?: string; sets?: number; reps?: number | string }>
  templateId?: string
  setKey?: string
  kg?: number
  todoId?: string
  // LeadPilot (freelance leads) fields
  businessName?: string
  businessType?: string
  phone?: string
  address?: string
  area?: string
  mapsUrl?: string
  hasWebsite?: string
  websiteUrl?: string
  outcome?: string
  note?: string
  nextFollowUpDate?: string
  nextFollowUpTime?: string
  followUpNote?: string
  leadId?: string
  source?: string
  sourceRef?: string
}

export interface ActionResult {
  applied: string[]
  skipped: string[]
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const TIME_RE = /^\d{2}:\d{2}$/

function clampDuration(value: unknown, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n) || n <= 0) return fallback
  return Math.min(480, Math.max(5, Math.round(n)))
}

function categoryOf(value: unknown): Category {
  return (CATEGORIES as readonly string[]).includes(value as string)
    ? (value as Category)
    : 'project'
}

function hashTime(date: unknown, time: unknown): string | null {
  if (typeof date !== 'string' || !DATE_RE.test(date)) return null
  if (typeof time !== 'string' || !TIME_RE.test(time)) return null
  return fromDateAndTime(date, time)
}

function actionStart(action: ChatAction): string | null {
  if (typeof action.start === 'string' && action.start) {
    const parsed = new Date(action.start)
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString()
  }
  return hashTime(action.date, action.time)
}

function durationOf(action: ChatAction, fallback: number): number {
  return clampDuration(action.durationMin ?? action.duration ?? action.minutes, fallback)
}

const LEAD_STATUSES: LeadStatus[] = [
  'new',
  'called',
  'interested',
  'callback',
  'won',
  'lost',
  'no_answer',
  'not_reachable',
]

function leadStatusOf(value: unknown): LeadStatus | undefined {
  return LEAD_STATUSES.includes(value as LeadStatus) ? (value as LeadStatus) : undefined
}

function findLead(action: ChatAction): Lead | undefined {
  const store = useStore.getState()
  const id = action.leadId ?? action.id
  if (id) {
    const byId = store.leads.find((lead) => lead.id === id)
    if (byId) return byId
  }
  const name = (action.businessName ?? action.title ?? action.name ?? '').trim().toLowerCase()
  if (!name) return undefined
  return (
    store.leads.find((lead) => lead.businessName.toLowerCase() === name) ??
    store.leads.find((lead) => lead.businessName.toLowerCase().includes(name))
  )
}

/**
 * Creates (or moves) the Meraki task + calendar block for a lead callback.
 * Labelled with source/sourceRef so the Tasks tab shows a "from LeadPilot"
 * badge and the calendar shows it on the callback day (reminders fire too).
 */
export function scheduleLeadCallback(
  lead: Lead,
  date: string,
  time: string | undefined,
  note?: string,
): Lead {
  const store = useStore.getState()
  const safeTime = time && TIME_RE.test(time) ? time : '10:00'
  const start = fromDateAndTime(date, safeTime)
  const end = addMinutesIso(start, 15)
  const title = `Call back: ${lead.businessName}${lead.phone ? ` (${lead.phone})` : ''}`
  const followUpNote = note ?? lead.followUpNote

  const existingTodo = lead.merakiTodoId
    ? store.todos.find((todo) => todo.id === lead.merakiTodoId)
    : undefined
  let todoId = existingTodo?.id
  let blockId = lead.merakiBlockId ?? existingTodo?.blockId

  if (existingTodo && !existingTodo.doneAt) {
    store.updateTodo(todoId!, {
      title,
      dueDate: date,
      source: 'leadpilot',
      sourceRef: lead.id,
    })
    store.scheduleTodo(todoId!, start, 15)
    const block = blockId ? store.blocks.find((item) => item.id === blockId) : undefined
    if (block) {
      store.updateBlock(block.id, {
        title,
        category: 'call',
        notes: followUpNote,
        source: 'leadpilot',
        sourceRef: lead.id,
      })
      blockId = block.id
    } else {
      blockId = store.addBlock({
        title,
        category: 'call',
        start,
        end,
        notes: followUpNote,
        todoId,
        source: 'leadpilot',
        sourceRef: lead.id,
      })
      store.updateTodo(todoId!, { blockId })
    }
  } else {
    todoId = store.addTodo(title, {
      priority: 1,
      estimateMin: 15,
      dueDate: date,
      source: 'leadpilot',
      sourceRef: lead.id,
    })
    blockId = store.addBlock({
      title,
      category: 'call',
      start,
      end,
      notes: followUpNote,
      todoId,
      source: 'leadpilot',
      sourceRef: lead.id,
    })
    store.updateTodo(todoId, { blockId })
  }

  const next: Lead = {
    ...lead,
    status: 'callback',
    nextFollowUpDate: date,
    nextFollowUpTime: safeTime,
    followUpNote,
    merakiTodoId: todoId,
    merakiBlockId: blockId,
    updatedAt: new Date().toISOString(),
  }
  store.saveLead(next)
  return next
}

function leadPatchFromAction(action: ChatAction): Partial<Lead> {
  const patch: Partial<Lead> = {}
  const status = leadStatusOf(action.status)
  if (status) patch.status = status
  if (typeof action.phone === 'string') patch.phone = action.phone
  if (typeof action.notes === 'string') patch.notes = action.notes
  if (typeof action.address === 'string') patch.address = action.address
  if (typeof action.area === 'string') patch.area = action.area
  if (typeof action.mapsUrl === 'string') patch.mapsUrl = action.mapsUrl
  if (typeof action.websiteUrl === 'string') patch.websiteUrl = action.websiteUrl
  if (typeof action.businessType === 'string') patch.businessType = action.businessType
  if (
    action.hasWebsite === 'yes' ||
    action.hasWebsite === 'no' ||
    action.hasWebsite === 'unknown'
  ) {
    patch.hasWebsite = action.hasWebsite
  }
  const name = (action.businessName ?? '').trim()
  if (name) patch.businessName = name
  return patch
}

export function executeChatActions(actions: ChatAction[]): ActionResult {
  const applied: string[] = []
  const skipped: string[] = []
  const store = useStore.getState()

  for (const action of actions.slice(0, 10)) {
    try {
      switch (action.type) {
        case 'create_block': {
          const title = (action.title ?? action.text ?? '').trim()
          const start = actionStart(action)
          if (!title || !start) {
            skipped.push('create block (missing title or date/time)')
            break
          }
          const duration = durationOf(action, 60)
          const end = addMinutesIso(start, duration)
          const category = categoryOf(action.category)
          if (action.alsoTodo) {
            const priority = [1, 2, 3].includes(action.priority ?? 2)
              ? (action.priority as 1 | 2 | 3)
              : 2
            const todoId = store.addTodo(title, {
              priority,
              estimateMin: duration,
            })
            store.addBlock({
              title,
              category,
              start,
              end,
              notes: action.notes,
              todoId,
            })
            // Links todo.blockId and keeps one shared time.
            store.scheduleTodo(todoId, start, duration)
          } else {
            store.addBlock({ title, category, start, end, notes: action.notes })
          }
          applied.push(`Created “${title}”`)
          break
        }

        case 'create_todo': {
          const title = (action.title ?? action.text ?? '').trim()
          if (!title) {
            skipped.push('create task (missing title)')
            break
          }
          const priority = [1, 2, 3].includes(action.priority ?? 2)
            ? (action.priority as 1 | 2 | 3)
            : 2
          const id = store.addTodo(title, {
            priority,
            estimateMin: clampDuration(action.estimateMin, 45),
          })
          const start = actionStart(action)
          if (start) store.scheduleTodo(id, start, durationOf(action, 30))
          applied.push(`Added task “${title}”`)
          break
        }

        case 'schedule_todo': {
          const id = action.id ?? action.todoId
          const start = actionStart(action)
          const todo = id ? store.todos.find((item) => item.id === id) : undefined
          if (!id || !start || !todo) {
            skipped.push('schedule task (task not found)')
            break
          }
          store.scheduleTodo(id, start, durationOf(action, todo.estimateMin ?? 60))
          applied.push(`Scheduled “${todo.title}”`)
          break
        }

        case 'auto_schedule_todo': {
          const id = action.id ?? action.todoId
          const todo = id ? store.todos.find((item) => item.id === id) : undefined
          if (!id || !todo) {
            skipped.push('auto-schedule task (task not found)')
            break
          }
          store.autoScheduleTodo(id)
          applied.push(`Auto-scheduled “${todo.title}” into the next free slot`)
          break
        }

        case 'update_block':
        case 'move_block': {
          const id = action.id
          const existing = id ? store.blocks.find((block) => block.id === id) : undefined
          if (!id || !existing) {
            skipped.push('move block (block not found)')
            break
          }
          const start = actionStart(action)
          const patch: Parameters<typeof store.updateBlock>[1] = {}
          if (action.title?.trim()) patch.title = action.title.trim()
          if (action.notes !== undefined) patch.notes = action.notes
          if (typeof action.category === 'string') patch.category = categoryOf(action.category)
          if (['scheduled', 'done', 'skipped'].includes(action.status ?? '')) {
            patch.status = action.status as 'scheduled' | 'done' | 'skipped'
          }
          if (start) {
            const duration = durationOf(
              action,
              Math.max(5, (new Date(existing.end).getTime() - new Date(existing.start).getTime()) / 60000),
            )
            patch.start = start
            patch.end = addMinutesIso(start, duration)
          } else if (action.durationMin || action.duration || action.minutes) {
            patch.end = addMinutesIso(existing.start, durationOf(action, 60))
          }
          store.updateBlock(id, patch)
          applied.push(`Updated “${existing.title}”`)
          break
        }

        case 'delete_block': {
          const block = action.id
            ? store.blocks.find((item) => item.id === action.id)
            : undefined
          if (!block) {
            skipped.push('delete block (not found)')
            break
          }
          store.removeBlock(block.id)
          applied.push(`Deleted “${block.title}”`)
          break
        }

        case 'delete_todo': {
          const id = action.id ?? action.todoId
          const todo = id ? store.todos.find((item) => item.id === id) : undefined
          if (!id || !todo) {
            skipped.push('delete task (not found)')
            break
          }
          store.removeTodo(id)
          applied.push(`Deleted task “${todo.title}”`)
          break
        }

        case 'unschedule_todo': {
          const id = action.id ?? action.todoId
          const todo = id ? store.todos.find((item) => item.id === id) : undefined
          if (!id || !todo) {
            skipped.push('unschedule task (task not found)')
            break
          }
          store.unscheduleTodo(id)
          applied.push(`Unscheduled “${todo.title}”`)
          break
        }

        case 'toggle_block_done': {
          const block = action.id
            ? store.blocks.find((item) => item.id === action.id)
            : undefined
          if (!block) {
            skipped.push('mark block done (not found)')
            break
          }
          store.toggleBlockDone(block.id)
          applied.push(`Toggled done: “${block.title}”`)
          break
        }

        case 'toggle_todo': {
          const id = action.id ?? action.todoId
          const todo = id ? store.todos.find((item) => item.id === id) : undefined
          if (!id || !todo) {
            skipped.push('mark task done (not found)')
            break
          }
          store.toggleTodo(id)
          applied.push(`Toggled done: “${todo.title}”`)
          break
        }

        case 'create_meal_template': {
          const name = (action.name ?? action.title ?? '').trim()
          const time = typeof action.time === 'string' && TIME_RE.test(action.time) ? action.time : '12:00'
          if (!name) {
            skipped.push('create meal (missing name)')
            break
          }
          store.saveMealTemplate({
            id: uid(),
            name,
            time,
            calories: clampDuration(action.calories, 500),
            protein: clampDuration(action.protein, 30),
            items: typeof action.items === 'string' ? action.items : '',
          })
          applied.push(`Added meal “${name}”`)
          break
        }

        case 'delete_meal_template': {
          const id = action.id ?? action.templateId
          const meal = id ? store.mealTemplates.find((item) => item.id === id) : undefined
          if (!id || !meal) {
            skipped.push('delete meal (not found)')
            break
          }
          store.removeMealTemplate(id)
          applied.push(`Deleted meal “${meal.name}”`)
          break
        }

        case 'create_workout_template': {
          const splitName = (action.splitName ?? action.title ?? '').trim()
          const weekday = action.weekday ?? action.weekDay
          const time = typeof action.time === 'string' && TIME_RE.test(action.time) ? action.time : '18:00'
          if (!splitName || typeof weekday !== 'number' || weekday < 0 || weekday > 6) {
            skipped.push('create workout (missing name or weekday)')
            break
          }
          store.saveWorkoutTemplate({
            id: uid(),
            splitName,
            weekday,
            start: typeof action.start === 'string' && TIME_RE.test(action.start) ? action.start : time,
            durationMin: durationOf(action, 60),
            exercises: (action.exercises ?? []).slice(0, 20).map((exercise) => ({
              id: uid(),
              name: (exercise.name ?? 'Exercise').trim() || 'Exercise',
              sets: clampDuration(exercise.sets, 3),
              reps: String(clampDuration(exercise.reps, 10)),
            })),
          })
          applied.push(`Added workout “${splitName}”`)
          break
        }

        case 'delete_workout_template': {
          const id = action.id ?? action.templateId
          const workout = id
            ? store.workoutTemplates.find((item) => item.id === id)
            : undefined
          if (!id || !workout) {
            skipped.push('delete workout (not found)')
            break
          }
          store.removeWorkoutTemplate(id)
          applied.push(`Deleted workout “${workout.splitName}”`)
          break
        }

        case 'toggle_meal': {
          const templateId = action.templateId ?? action.id
          const date = typeof action.date === 'string' && DATE_RE.test(action.date) ? action.date : null
          if (!templateId || !date) {
            skipped.push('toggle meal (missing meal or date)')
            break
          }
          store.toggleMeal(templateId, date)
          applied.push('Toggled meal')
          break
        }

        case 'toggle_set': {
          const templateId = action.templateId
          const date = typeof action.date === 'string' && DATE_RE.test(action.date) ? action.date : null
          if (!templateId || !date || !action.setKey) {
            skipped.push('toggle gym set (missing workout, date or set)')
            break
          }
          // setKey may be a plain number; normalize to the store's shape.
          const setKey = /:/.test(action.setKey)
            ? action.setKey
            : `${action.setKey}:1`
          store.toggleSet(templateId, date, setKey)
          applied.push('Toggled gym set')
          break
        }

        case 'log_weight': {
          const kg = Number(action.kg)
          const date = typeof action.date === 'string' && DATE_RE.test(action.date) ? action.date : null
          if (!Number.isFinite(kg) || !date) {
            skipped.push('log weight (missing kg or date)')
            break
          }
          store.logWeight(kg, date)
          applied.push(`Logged weight ${kg} kg`)
          break
        }

        case 'set_note': {
          const date = typeof action.date === 'string' && DATE_RE.test(action.date) ? action.date : null
          if (!date) {
            skipped.push('set note (missing date)')
            break
          }
          store.setNote(date, action.text ?? '')
          applied.push('Updated day note')
          break
        }

        case 'clear_chat': {
          store.clearChat()
          applied.push('Cleared chat')
          break
        }

        case 'create_lead': {
          const businessName = (action.businessName ?? action.title ?? action.name ?? '').trim()
          if (!businessName) {
            skipped.push('create lead (missing business name)')
            break
          }
          const now = new Date().toISOString()
          const callbackDate =
            typeof action.nextFollowUpDate === 'string' && DATE_RE.test(action.nextFollowUpDate)
              ? action.nextFollowUpDate
              : typeof action.date === 'string' && DATE_RE.test(action.date)
                ? action.date
                : undefined
          const lead: Lead = {
            id: uid(),
            businessName,
            businessType: action.businessType,
            phone: action.phone,
            address: action.address,
            area: action.area,
            mapsUrl: action.mapsUrl,
            hasWebsite:
              action.hasWebsite === 'yes' ||
              action.hasWebsite === 'no' ||
              action.hasWebsite === 'unknown'
                ? action.hasWebsite
                : 'unknown',
            websiteUrl: action.websiteUrl,
            status: leadStatusOf(action.status) ?? (callbackDate ? 'callback' : 'new'),
            notes: action.notes ?? action.note,
            nextFollowUpDate: callbackDate,
            nextFollowUpTime: action.nextFollowUpTime,
            followUpNote: action.followUpNote ?? action.note,
            createdAt: now,
            updatedAt: now,
          }
          store.saveLead(lead)
          if (callbackDate) {
            scheduleLeadCallback(
              lead,
              callbackDate,
              action.nextFollowUpTime,
              action.followUpNote ?? action.note,
            )
            applied.push(
              `Added lead “${businessName}” and scheduled its callback for ${callbackDate}`,
            )
          } else {
            applied.push(`Added lead “${businessName}”`)
          }
          break
        }

        case 'update_lead': {
          const lead = findLead(action)
          if (!lead) {
            skipped.push('update lead (lead not found)')
            break
          }
          store.saveLead({
            ...lead,
            ...leadPatchFromAction(action),
            id: lead.id,
            updatedAt: new Date().toISOString(),
          })
          applied.push(`Updated lead “${lead.businessName}”`)
          break
        }

        case 'delete_lead': {
          const lead = findLead(action)
          if (!lead) {
            skipped.push('delete lead (lead not found)')
            break
          }
          if (lead.merakiTodoId) store.removeTodo(lead.merakiTodoId)
          store.removeLead(lead.id)
          applied.push(`Deleted lead “${lead.businessName}”`)
          break
        }

        case 'log_lead_call': {
          const lead = findLead(action)
          if (!lead) {
            skipped.push('log call (lead not found)')
            break
          }
          const outcome = (action.outcome ?? 'called').trim() || 'called'
          const lowered = outcome.toLowerCase()
          const status: LeadStatus =
            leadStatusOf(outcome) ??
            (/not[_ ]interested|\blost\b|no thanks|reject|declined/.test(lowered)
              ? 'lost'
              : /\binterest/.test(lowered)
                ? 'interested'
                : /\bwon\b|sale|deal|convert|bought/.test(lowered)
                  ? 'won'
                  : /no answer|not reachable|no response/.test(lowered)
                    ? 'no_answer'
                    : /callback|call back|later/.test(lowered)
                      ? 'callback'
                      : 'called')
          const callbackDate =
            typeof action.nextFollowUpDate === 'string' && DATE_RE.test(action.nextFollowUpDate)
              ? action.nextFollowUpDate
              : typeof action.date === 'string' && DATE_RE.test(action.date)
                ? action.date
                : undefined
          const now = new Date().toISOString()
          store.logLeadCall(
            {
              id: uid(),
              leadId: lead.id,
              calledAt: now,
              outcome,
              note: action.note ?? action.notes,
              nextFollowUpDate: callbackDate,
              nextFollowUpTime: action.nextFollowUpTime,
            },
            {
              status: callbackDate ? 'callback' : status,
              lastCalledAt: now,
            },
          )
          if (callbackDate) {
            const fresh =
              useStore.getState().leads.find((item) => item.id === lead.id) ?? lead
            scheduleLeadCallback(
              fresh,
              callbackDate,
              action.nextFollowUpTime,
              action.followUpNote ?? action.note,
            )
            applied.push(
              `Logged call with “${lead.businessName}” and scheduled callback for ${callbackDate}`,
            )
          } else {
            applied.push(`Logged call with “${lead.businessName}”`)
          }
          break
        }

        case 'schedule_lead_callback': {
          const lead = findLead(action)
          const date =
            typeof action.nextFollowUpDate === 'string' && DATE_RE.test(action.nextFollowUpDate)
              ? action.nextFollowUpDate
              : typeof action.date === 'string' && DATE_RE.test(action.date)
                ? action.date
                : undefined
          if (!lead || !date) {
            skipped.push('schedule callback (lead or date missing)')
            break
          }
          scheduleLeadCallback(
            lead,
            date,
            action.nextFollowUpTime ?? action.time,
            action.followUpNote ?? action.note ?? action.notes,
          )
          applied.push(`Scheduled callback with “${lead.businessName}” for ${date}`)
          break
        }

        default:
          skipped.push(`unknown action “${action.type}”`)
      }
    } catch (error) {
      console.warn('[chat] action failed', action, error)
      skipped.push(`action “${action.type}” failed`)
    }
  }

  return { applied, skipped }
}

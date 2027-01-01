import { addDays, getDay, parseISO, startOfDay } from 'date-fns'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type {
  Block,
  BlockDraft,
  ChatMessage,
  ChatRole,
  DayNote,
  Lead,
  LeadCall,
  MealLog,
  MealTemplate,
  Settings,
  Todo,
  WeightEntry,
  WorkoutLog,
  WorkoutTemplate,
} from '../lib/types'
import {
  addMinutesIso,
  dateKey,
  isoAt,
  minutesOf,
} from '../lib/time'
import { defaultSettings } from '../lib/settings'
import {
  cloudDelete,
  cloudWrite,
  logId,
  routineBlockId,
  setSyncErrorListener,
} from '../lib/sync'
import { uid } from '../lib/utils'

const hhmm = (value: string): number => {
  const [h, m] = value.split(':').map(Number)
  return h * 60 + (m || 0)
}

export type CollectionKey =
  | 'blocks'
  | 'todos'
  | 'mealTemplates'
  | 'mealLogs'
  | 'workoutTemplates'
  | 'workoutLogs'
  | 'weights'
  | 'chat'
  | 'notes'
  | 'leads'
  | 'leadCalls'

interface StoreData {
  syncError: string | null
  blocks: Block[]
  todos: Todo[]
  mealTemplates: MealTemplate[]
  mealLogs: MealLog[]
  workoutTemplates: WorkoutTemplate[]
  workoutLogs: WorkoutLog[]
  weights: WeightEntry[]
  chat: ChatMessage[]
  notes: DayNote[]
  leads: Lead[]
  leadCalls: LeadCall[]
  settings: Settings
}

interface Actions {
  ensureDays: (days: string[]) => void
  addBlock: (draft: BlockDraft) => string
  updateBlock: (id: string, patch: Partial<Omit<Block, 'id'>>) => void
  removeBlock: (id: string) => void
  toggleBlockDone: (id: string) => void
  addTodo: (
    title: string,
    options?: {
      priority?: Todo['priority']
      estimateMin?: number
      dueDate?: string
      source?: string
      sourceRef?: string
    },
  ) => string
  updateTodo: (id: string, patch: Partial<Omit<Todo, 'id'>>) => void
  saveLead: (lead: Lead) => void
  removeLead: (id: string) => void
  logLeadCall: (call: LeadCall, leadPatch?: Partial<Lead>) => void
  toggleTodo: (id: string) => void
  removeTodo: (id: string) => void
  scheduleTodo: (id: string, start: string, durationMin?: number) => void
  unscheduleTodo: (id: string) => void
  autoScheduleTodo: (id: string) => void
  toggleMeal: (templateId: string, date: string) => void
  toggleSet: (templateId: string, date: string, setKey: string) => void
  logWeight: (kg: number, date: string) => void
  saveMealTemplate: (template: MealTemplate) => void
  removeMealTemplate: (id: string) => void
  saveWorkoutTemplate: (template: WorkoutTemplate) => void
  removeWorkoutTemplate: (id: string) => void
  setSettings: (patch: Partial<Settings>) => void
  addChatMessage: (text: string, role?: ChatRole) => void
  clearChat: () => void
  setNote: (date: string, text: string) => void
  replaceCollection: (key: CollectionKey, rows: unknown[]) => void
  replaceSettings: (settings: Settings) => void
  resetData: () => void
  undo: () => void
  redo: () => void
}

type Store = StoreData &
  Actions & { past: StoreData[]; future: StoreData[] }

function emptyData(): StoreData {
  return {
    syncError: null,
    blocks: [],
    todos: [],
    mealTemplates: [],
    mealLogs: [],
    workoutTemplates: [],
    workoutLogs: [],
    weights: [],
    chat: [],
    notes: [],
    leads: [],
    leadCalls: [],
    settings: defaultSettings(),
  }
}

let historyGuard = false

/** Runs `fn` without recording a history entry (hydration, undo, resets). */
export function withHistoryGuard<T>(fn: () => T): T {
  const previous = historyGuard
  historyGuard = true
  try {
    return fn()
  } finally {
    historyGuard = previous
  }
}

const HISTORY_COLLECTIONS: CollectionKey[] = [
  'blocks',
  'todos',
  'mealTemplates',
  'mealLogs',
  'workoutTemplates',
  'workoutLogs',
  'weights',
  'chat',
  'notes',
  'leads',
  'leadCalls',
]

function pickSnapshot(source: StoreData): StoreData {
  return {
    syncError: null,
    blocks: source.blocks,
    todos: source.todos,
    mealTemplates: source.mealTemplates,
    mealLogs: source.mealLogs,
    workoutTemplates: source.workoutTemplates,
    workoutLogs: source.workoutLogs,
    weights: source.weights,
    chat: source.chat,
    notes: source.notes,
    leads: source.leads,
    leadCalls: source.leadCalls,
    settings: source.settings,
  }
}

function sameSnapshot(a: StoreData, b: StoreData): boolean {
  return (
    a.blocks === b.blocks &&
    a.todos === b.todos &&
    a.mealTemplates === b.mealTemplates &&
    a.mealLogs === b.mealLogs &&
    a.workoutTemplates === b.workoutTemplates &&
    a.workoutLogs === b.workoutLogs &&
    a.weights === b.weights &&
    a.chat === b.chat &&
    a.notes === b.notes &&
    a.leads === b.leads &&
    a.leadCalls === b.leadCalls &&
    a.settings === b.settings
  )
}

function rowId(row: unknown): string | undefined {
  const record = row as { id?: string; date?: string }
  return record.id ?? record.date
}

/** Writes the difference between two snapshots through to Firestore. */
function syncDiff(from: StoreData, to: StoreData): void {
  for (const key of HISTORY_COLLECTIONS) {
    const fromMap = new Map<string, unknown>()
    for (const row of from[key]) {
      const id = rowId(row)
      if (id) fromMap.set(id, row)
    }
    const toMap = new Map<string, unknown>()
    for (const row of to[key]) {
      const id = rowId(row)
      if (id) toMap.set(id, row)
    }
    for (const [id, row] of toMap) {
      const prev = fromMap.get(id)
      if (!prev || JSON.stringify(prev) !== JSON.stringify(row)) {
        cloudWrite(key, id, row as object)
      }
    }
    for (const id of fromMap.keys()) {
      if (!toMap.has(id)) cloudDelete(key, id)
    }
  }
  if (JSON.stringify(from.settings) !== JSON.stringify(to.settings)) {
    cloudWrite('settings', 'main', to.settings)
  }
}

export const useStore = create<Store>()(
  persist(
    (set, get) => ({
      ...emptyData(),
      past: [],
      future: [],

      ensureDays: (days) => {
        const {
          blocks,
          settings,
          mealTemplates,
          mealLogs,
          workoutTemplates,
        } = get()
        const existing = new Set(
          blocks
            .filter((block) => block.origin)
            .map((block) => `${block.origin}|${block.date}`),
        )
        const suppressed = new Set(settings.deletedRoutineKeys)
        const additions: Block[] = []

        for (const day of days) {
          const date = parseISO(day)
          const weekday = getDay(date)

          for (const meal of mealTemplates) {
            const origin = `meal:${meal.id}`
            const signature = `${origin}|${day}`
            if (existing.has(signature) || suppressed.has(signature)) continue
            const eaten = mealLogs.some(
              (log) => log.templateId === meal.id && log.date === day,
            )
            additions.push({
              id: routineBlockId('meal', meal.id, day),
              date: day,
              title: meal.name,
              category: 'meal',
              start: isoAt(date, hhmm(meal.time)),
              end: isoAt(date, hhmm(meal.time) + 30),
              status: eaten ? 'done' : 'scheduled',
              origin,
            })
          }

          const workout = workoutTemplates.find(
            (template) => template.weekday === weekday,
          )
          if (workout) {
            const origin = `gym:${workout.id}`
            const signature = `${origin}|${day}`
            if (!existing.has(signature) && !suppressed.has(signature)) {
              const startMin = hhmm(workout.start)
              additions.push({
                id: routineBlockId('gym', workout.id, day),
                date: day,
                title: `Gym — ${workout.splitName}`,
                category: 'gym',
                start: isoAt(date, startMin),
                end: isoAt(date, startMin + workout.durationMin),
                status: 'scheduled',
                origin,
              })
            }
          }
        }

        if (additions.length > 0) {
          withHistoryGuard(() => {
            set({ blocks: [...blocks, ...additions] })
          })
          for (const block of additions) {
            cloudWrite('blocks', block.id, block)
          }
        }
      },

      addBlock: (draft) => {
        const block: Block = {
          ...draft,
          id: draft.id ?? uid(),
          date: dateKey(draft.start),
          status: draft.status ?? 'scheduled',
        }
        set((state) => ({ blocks: [...state.blocks, block] }))
        cloudWrite('blocks', block.id, block)
        return block.id
      },

      updateBlock: (id, patch) => {
        const existing = get().blocks.find((block) => block.id === id)
        if (!existing) return
        const next: Block = {
          ...existing,
          ...patch,
          ...(patch.start ? { date: dateKey(patch.start) } : {}),
        }
        set((state) => ({
          blocks: state.blocks.map((block) => (block.id === id ? next : block)),
        }))
        cloudWrite('blocks', next.id, next)
      },

      removeBlock: (id) => {
        const state = get()
        const target = state.blocks.find((block) => block.id === id)
        if (!target) return
        const unlinked = state.todos.filter((todo) => todo.blockId === id)
        const hidden = target.origin
          ? [...state.settings.deletedRoutineKeys, `${target.origin}|${target.date}`]
          : state.settings.deletedRoutineKeys
        const settings = { ...state.settings, deletedRoutineKeys: hidden }

        set({
          blocks: state.blocks.filter((block) => block.id !== id),
          todos: state.todos.map((todo) =>
            todo.blockId === id ? { ...todo, blockId: undefined } : todo,
          ),
          settings,
        })

        cloudDelete('blocks', id)
        for (const todo of unlinked) {
          cloudWrite('todos', todo.id, { ...todo, blockId: undefined })
        }
        if (target.origin) cloudWrite('settings', 'main', settings)
      },

      toggleBlockDone: (id) => {
        const state = get()
        const target = state.blocks.find((block) => block.id === id)
        if (!target) return
        const done = target.status !== 'done'
        const nextBlock: Block = {
          ...target,
          status: done ? 'done' : 'scheduled',
        }
        const linked = target.todoId
          ? state.todos.find((todo) => todo.id === target.todoId)
          : undefined
        const nextTodo = linked
          ? {
              ...linked,
              doneAt: done ? new Date().toISOString() : undefined,
            }
          : undefined

        set({
          blocks: state.blocks.map((block) =>
            block.id === id ? nextBlock : block,
          ),
          todos: nextTodo
            ? state.todos.map((todo) =>
                todo.id === nextTodo.id ? nextTodo : todo,
              )
            : state.todos,
        })

        cloudWrite('blocks', nextBlock.id, nextBlock)
        if (nextTodo) cloudWrite('todos', nextTodo.id, nextTodo)
      },

      addTodo: (title, options) => {
        const trimmed = title.trim()
        if (!trimmed) return ''
        const todo: Todo = {
          id: uid(),
          title: trimmed,
          priority: options?.priority ?? 2,
          estimateMin: options?.estimateMin ?? 45,
          dueDate: options?.dueDate,
          source: options?.source,
          sourceRef: options?.sourceRef,
          createdAt: new Date().toISOString(),
        }
        set((state) => ({ todos: [todo, ...state.todos] }))
        cloudWrite('todos', todo.id, todo)
        return todo.id
      },

      toggleTodo: (id) => {
        const state = get()
        const target = state.todos.find((todo) => todo.id === id)
        if (!target) return
        const done = !target.doneAt
        const nextTodo: Todo = {
          ...target,
          doneAt: done ? new Date().toISOString() : undefined,
        }
        const linked = target.blockId
          ? state.blocks.find((block) => block.id === target.blockId)
          : undefined
        const nextBlock: Block | undefined = linked
          ? { ...linked, status: done ? 'done' : 'scheduled' }
          : undefined

        set({
          todos: state.todos.map((todo) =>
            todo.id === id ? nextTodo : todo,
          ),
          blocks: nextBlock
            ? state.blocks.map((block) =>
                block.id === nextBlock.id ? nextBlock : block,
              )
            : state.blocks,
        })

        cloudWrite('todos', nextTodo.id, nextTodo)
        if (nextBlock) cloudWrite('blocks', nextBlock.id, nextBlock)
        // LeadPilot link: completing the callback task in Meraki clears the
        // lead's follow-up there (and un-completing restores callback state).
        if (target.source === 'leadpilot' && target.sourceRef) {
          const lead = get().leads.find((item) => item.id === target.sourceRef)
          if (lead) {
            const nextLead: Lead = done
              ? {
                  ...lead,
                  status: lead.status === 'callback' ? 'called' : lead.status,
                  nextFollowUpDate: undefined,
                  nextFollowUpTime: undefined,
                  followUpNote: undefined,
                  updatedAt: new Date().toISOString(),
                }
              : { ...lead, status: 'callback', updatedAt: new Date().toISOString() }
            set((state) => ({
              leads: state.leads.map((item) => (item.id === lead.id ? nextLead : item)),
            }))
            cloudWrite('leads', nextLead.id, nextLead)
          }
        }
      },

      updateTodo: (id, patch) => {
        const existing = get().todos.find((todo) => todo.id === id)
        if (!existing) return
        const next: Todo = { ...existing, ...patch }
        set((state) => ({
          todos: state.todos.map((todo) => (todo.id === id ? next : todo)),
        }))
        cloudWrite('todos', next.id, next)
      },

      saveLead: (lead) => {
        const exists = get().leads.some((item) => item.id === lead.id)
        set((state) => ({
          leads: exists
            ? state.leads.map((item) => (item.id === lead.id ? lead : item))
            : [lead, ...state.leads],
        }))
        cloudWrite('leads', lead.id, lead)
      },

      removeLead: (id) => {
        const calls = get().leadCalls.filter((call) => call.leadId === id)
        set((state) => ({
          leads: state.leads.filter((item) => item.id !== id),
          leadCalls: state.leadCalls.filter((call) => call.leadId !== id),
        }))
        cloudDelete('leads', id)
        for (const call of calls) cloudDelete('leadCalls', call.id)
      },

      logLeadCall: (call, leadPatch) => {
        const lead = get().leads.find((item) => item.id === call.leadId)
        const nextLead: Lead | undefined = lead
          ? { ...lead, ...leadPatch, id: lead.id, updatedAt: new Date().toISOString() }
          : undefined
        set((state) => ({
          leadCalls: [call, ...state.leadCalls],
          leads: nextLead
            ? state.leads.map((item) => (item.id === lead!.id ? nextLead : item))
            : state.leads,
        }))
        cloudWrite('leadCalls', call.id, call)
        if (nextLead) cloudWrite('leads', nextLead.id, nextLead)
      },

      removeTodo: (id) => {
        const target = get().todos.find((todo) => todo.id === id)
        if (target?.blockId) get().removeBlock(target.blockId)
        set((state) => ({ todos: state.todos.filter((todo) => todo.id !== id) }))
        cloudDelete('todos', id)
      },

      scheduleTodo: (id, start, durationMin) => {
        const state = get()
        const todo = state.todos.find((item) => item.id === id)
        if (!todo) return
        const end = addMinutesIso(
          start,
          durationMin ?? todo.estimateMin ?? 60,
        )
        const linked = todo.blockId
          ? state.blocks.find((block) => block.id === todo.blockId)
          : state.blocks.find((block) => block.todoId === todo.id)
        if (linked) {
          state.updateBlock(linked.id, {
            start,
            end,
            date: dateKey(start),
          })
          if (todo.blockId !== linked.id) {
            const nextTodo: Todo = { ...todo, blockId: linked.id }
            set((current) => ({
              todos: current.todos.map((item) =>
                item.id === id ? nextTodo : item,
              ),
            }))
            cloudWrite('todos', nextTodo.id, nextTodo)
          }
          return
        }
        const blockId = state.addBlock({
          title: todo.title,
          category: 'project',
          start,
          end,
          todoId: todo.id,
        })
        const nextTodo: Todo = { ...todo, blockId }
        set((current) => ({
          todos: current.todos.map((item) =>
            item.id === id ? nextTodo : item,
          ),
        }))
        cloudWrite('todos', nextTodo.id, nextTodo)
      },

      unscheduleTodo: (id) => {
        const todo = get().todos.find((item) => item.id === id)
        if (todo?.blockId) get().removeBlock(todo.blockId)
      },

      autoScheduleTodo: (id) => {
        const state = get()
        const todo = state.todos.find((item) => item.id === id)
        if (!todo || todo.blockId) return
        const duration = todo.estimateMin ?? 60
        let day = startOfDay(new Date())
        const nowMinutes = new Date().getHours() * 60 + new Date().getMinutes()
        let startMin = Math.max(
          Math.ceil((nowMinutes + 15) / 30) * 30,
          9 * 60,
        )

        for (let offset = 0; offset < 3; offset += 1) {
          const key = dateKey(day)
          const intervals = state.blocks
            .filter((block) => block.date === key)
            .map((block) => [minutesOf(block.start), minutesOf(block.end)])
          for (
            let minute = startMin;
            minute + duration <= 23 * 60;
            minute += 30
          ) {
            const overlaps = intervals.some(
              ([start, end]) => minute < end && minute + duration > start,
            )
            if (!overlaps) {
              state.scheduleTodo(id, isoAt(day, minute), duration)
              return
            }
          }
          day = addDays(day, 1)
          startMin = 9 * 60
        }
      },

      toggleMeal: (templateId, date) => {
        const state = get()
        const id = logId(templateId, date)
        const existing = state.mealLogs.find(
          (log) => log.templateId === templateId && log.date === date,
        )
        const origin = `meal:${templateId}`
        const linked = state.blocks.find(
          (block) => block.origin === origin && block.date === date,
        )
        const nextBlock: Block | undefined = linked
          ? {
              ...linked,
              status: existing ? ('scheduled' as const) : ('done' as const),
            }
          : undefined

        set({
          mealLogs: existing
            ? state.mealLogs.filter((log) => log.id !== existing.id)
            : [...state.mealLogs, { id, templateId, date }],
          blocks: nextBlock
            ? state.blocks.map((block) =>
                block.id === nextBlock.id ? nextBlock : block,
              )
            : state.blocks,
        })

        if (existing) cloudDelete('mealLogs', existing.id)
        else cloudWrite('mealLogs', id, { id, templateId, date })
        if (nextBlock) cloudWrite('blocks', nextBlock.id, nextBlock)
      },

      toggleSet: (templateId, date, setKey) => {
        const state = get()
        const id = logId(templateId, date)
        const existing = state.workoutLogs.find((log) => log.id === id)
        const nextLog: WorkoutLog = existing
          ? {
              ...existing,
              doneSets: existing.doneSets.includes(setKey)
                ? existing.doneSets.filter((key) => key !== setKey)
                : [...existing.doneSets, setKey],
            }
          : { id, templateId, date, doneSets: [setKey] }

        set({
          workoutLogs: existing
            ? state.workoutLogs.map((log) => (log.id === id ? nextLog : log))
            : [...state.workoutLogs, nextLog],
        })
        cloudWrite('workoutLogs', id, nextLog)
      },

      logWeight: (kg, date) => {
        if (!Number.isFinite(kg) || kg <= 0) return
        const state = get()
        const existing = state.weights.find((entry) => entry.date === date)
        const entry: WeightEntry = { id: date, date, kg }
        set({
          weights: existing
            ? state.weights.map((item) => (item.id === existing.id ? entry : item))
            : [...state.weights, entry],
        })
        cloudWrite('weights', date, entry)
      },

      saveMealTemplate: (template) => {
        const state = get()
        const exists = state.mealTemplates.some((meal) => meal.id === template.id)
        const origin = `meal:${template.id}`
        const startMin = hhmm(template.time)
        const updatedBlocks: Block[] = []
        const blocks = state.blocks.map((block) => {
          if (block.origin !== origin) return block
          const next: Block = {
            ...block,
            title: template.name,
            start: isoAt(parseISO(block.date), startMin),
            end: isoAt(parseISO(block.date), startMin + 30),
          }
          updatedBlocks.push(next)
          return next
        })

        set({
          mealTemplates: exists
            ? state.mealTemplates.map((meal) =>
                meal.id === template.id ? template : meal,
              )
            : [...state.mealTemplates, template],
          blocks,
        })
        cloudWrite('mealTemplates', template.id, template)
        for (const block of updatedBlocks) cloudWrite('blocks', block.id, block)
        queueMicrotask(() => {
          get().ensureDays(
            Array.from({ length: 7 }, (_, index) =>
              dateKey(addDays(new Date(), index)),
            ),
          )
        })
      },

      removeMealTemplate: (id) => {
        const state = get()
        const origin = `meal:${id}`
        const today = dateKey(new Date())
        const removedBlocks = state.blocks.filter(
          (block) => block.origin === origin && block.date >= today,
        )
        const removedLogs = state.mealLogs.filter(
          (log) => log.templateId === id,
        )

        set({
          mealTemplates: state.mealTemplates.filter((meal) => meal.id !== id),
          mealLogs: state.mealLogs.filter((log) => log.templateId !== id),
          blocks: state.blocks.filter(
            (block) => !(block.origin === origin && block.date >= today),
          ),
        })
        cloudDelete('mealTemplates', id)
        for (const block of removedBlocks) cloudDelete('blocks', block.id)
        for (const log of removedLogs) cloudDelete('mealLogs', log.id)
      },

      saveWorkoutTemplate: (template) => {
        const state = get()
        const exists = state.workoutTemplates.some(
          (item) => item.id === template.id,
        )
        const origin = `gym:${template.id}`
        const startMin = hhmm(template.start)
        const updatedBlocks: Block[] = []
        const blocks = state.blocks.map((block) => {
          if (block.origin !== origin) return block
          const next: Block = {
            ...block,
            title: `Gym — ${template.splitName}`,
            start: isoAt(parseISO(block.date), startMin),
            end: isoAt(parseISO(block.date), startMin + template.durationMin),
          }
          updatedBlocks.push(next)
          return next
        })

        set({
          workoutTemplates: exists
            ? state.workoutTemplates.map((item) =>
                item.id === template.id ? template : item,
              )
            : [...state.workoutTemplates, template],
          blocks,
        })
        cloudWrite('workoutTemplates', template.id, template)
        for (const block of updatedBlocks) cloudWrite('blocks', block.id, block)
        queueMicrotask(() => {
          get().ensureDays(
            Array.from({ length: 7 }, (_, index) =>
              dateKey(addDays(new Date(), index)),
            ),
          )
        })
      },

      removeWorkoutTemplate: (id) => {
        const state = get()
        const origin = `gym:${id}`
        const today = dateKey(new Date())
        const removedBlocks = state.blocks.filter(
          (block) => block.origin === origin && block.date >= today,
        )
        const removedLogs = state.workoutLogs.filter(
          (log) => log.templateId === id,
        )

        set({
          workoutTemplates: state.workoutTemplates.filter(
            (template) => template.id !== id,
          ),
          workoutLogs: state.workoutLogs.filter((log) => log.templateId !== id),
          blocks: state.blocks.filter(
            (block) => !(block.origin === origin && block.date >= today),
          ),
        })
        cloudDelete('workoutTemplates', id)
        for (const block of removedBlocks) cloudDelete('blocks', block.id)
        for (const log of removedLogs) cloudDelete('workoutLogs', log.id)
      },

      setSettings: (patch) => {
        const settings = { ...get().settings, ...patch }
        set({ settings })
        cloudWrite('settings', 'main', settings)
      },

      addChatMessage: (text, role = 'user') => {
        const trimmed = text.trim()
        if (!trimmed) return
        const message: ChatMessage = {
          id: uid(),
          role,
          text: trimmed,
          createdAt: new Date().toISOString(),
        }
        set((state) => ({ chat: [...state.chat, message] }))
        cloudWrite('chat', message.id, message)
      },

      clearChat: () => {
        for (const message of get().chat) cloudDelete('chat', message.id)
        set({ chat: [] })
      },

      setNote: (date, text) => {
        const existing = get().notes.find((note) => note.date === date)
        if (!text.trim()) {
          if (!existing) return
          set({ notes: get().notes.filter((note) => note.date !== date) })
          cloudDelete('notes', date)
          return
        }
        const note: DayNote = {
          id: date,
          date,
          text,
          updatedAt: new Date().toISOString(),
        }
        set({
          notes: existing
            ? get().notes.map((entry) => (entry.date === date ? note : entry))
            : [...get().notes, note],
        })
        cloudWrite('notes', date, note)
      },

      replaceCollection: (key, rows) => {
        switch (key) {
          case 'blocks':
            set({ blocks: rows as Block[] })
            break
          case 'todos':
            set({ todos: rows as Todo[] })
            break
          case 'mealTemplates':
            set({ mealTemplates: rows as MealTemplate[] })
            break
          case 'mealLogs':
            set({ mealLogs: rows as MealLog[] })
            break
          case 'workoutTemplates':
            set({ workoutTemplates: rows as WorkoutTemplate[] })
            break
          case 'workoutLogs':
            set({ workoutLogs: rows as WorkoutLog[] })
            break
          case 'weights':
            set({ weights: rows as WeightEntry[] })
            break
          case 'chat':
            set({ chat: rows as ChatMessage[] })
            break
          case 'notes':
            set({ notes: rows as DayNote[] })
            break
          case 'leads':
            set({ leads: rows as Lead[] })
            break
          case 'leadCalls':
            set({ leadCalls: rows as LeadCall[] })
            break
        }
      },

      replaceSettings: (settings) => {
        set({ settings })
      },

      resetData: () => {
        withHistoryGuard(() => {
          set({ ...emptyData(), past: [], future: [] })
        })
      },

      undo: () => {
        const state = get()
        const target = state.past[state.past.length - 1]
        if (!target) return
        const current = pickSnapshot(state)
        withHistoryGuard(() => {
          set({
            ...target,
            past: state.past.slice(0, -1),
            future: [current, ...state.future].slice(0, 50),
          })
        })
        syncDiff(current, target)
      },

      redo: () => {
        const state = get()
        const target = state.future[0]
        if (!target) return
        const current = pickSnapshot(state)
        withHistoryGuard(() => {
          set({
            ...target,
            past: [...state.past.slice(-49), current],
            future: state.future.slice(1),
          })
        })
        syncDiff(current, target)
      },
    }),
    {
      name: 'dcc-store-v2',
      version: 1,
      partialize: (state): StoreData => ({
        syncError: null,
        blocks: state.blocks,
        todos: state.todos,
        mealTemplates: state.mealTemplates,
        mealLogs: state.mealLogs,
        workoutTemplates: state.workoutTemplates,
        workoutLogs: state.workoutLogs,
        weights: state.weights,
        chat: state.chat,
        notes: state.notes,
        leads: state.leads,
        leadCalls: state.leadCalls,
        settings: state.settings,
      }),
    },
  ),
)

setSyncErrorListener((message) => {
  useStore.setState({ syncError: message })
})

// History: every user mutation pushes the previous data snapshot (capped).
// Hydration, resets, undo/redo and routine materialization are guarded.
useStore.subscribe((state, prev) => {
  if (historyGuard) return
  if (!sameSnapshot(state, prev)) {
    useStore.setState({
      past: [...prev.past.slice(-49), pickSnapshot(prev)],
      future: [],
    })
  }
})

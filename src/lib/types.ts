export const CATEGORIES = [
  'project',
  'gym',
  'meal',
  'call',
  'personal',
] as const

export type Category = (typeof CATEGORIES)[number]

export type BlockStatus = 'scheduled' | 'done' | 'skipped'

export interface Block {
  id: string
  /** Local calendar day, `yyyy-MM-dd`. */
  date: string
  title: string
  category: Category
  /** ISO timestamp. */
  start: string
  /** ISO timestamp. */
  end: string
  status: BlockStatus
  /** Links a block back to the to-do it was scheduled from. */
  todoId?: string
  /** Stable key for blocks materialized from a routine (`gym:<id>`, `meal:<id>`). */
  origin?: string
  notes?: string
}

export interface BlockDraft {
  id?: string
  title: string
  category: Category
  start: string
  end: string
  status?: BlockStatus
  todoId?: string
  origin?: string
  notes?: string
}

export interface Todo {
  id: string
  title: string
  priority: 1 | 2 | 3
  estimateMin: number
  dueDate?: string
  blockId?: string
  doneAt?: string
  createdAt: string
}

export interface MealTemplate {
  id: string
  name: string
  /** `HH:mm` */
  time: string
  calories: number
  protein: number
  items: string
}

export interface MealLog {
  id: string
  templateId: string
  date: string
}

export interface Exercise {
  id: string
  name: string
  sets: number
  reps: string
}

export interface WorkoutTemplate {
  id: string
  splitName: string
  /** 0 = Sunday … 6 = Saturday */
  weekday: number
  /** `HH:mm` */
  start: string
  durationMin: number
  exercises: Exercise[]
}

export interface WorkoutLog {
  id: string
  templateId: string
  date: string
  /** Keys shaped `${exerciseId}:${setNumber}`. */
  doneSets: string[]
  weightKg?: number
}

export interface WeightEntry {
  id: string
  date: string
  kg: number
}

export interface Settings {
  /** Where reminders are emailed. Defaults to the signed-in Google address. */
  reminderEmail: string
  remindersEnabled: boolean
  /** Minutes before the block start. `0` means at the start time. */
  leadMinutes: number[]
  /** IANA zone, used by the reminder job to resolve "today". */
  timezone: string
  /** Routine block keys the user deleted, so materialization never re-adds them. */
  deletedRoutineKeys: string[]
}

export type ChatRole = 'user' | 'assistant' | 'system'

/** One notepad entry per calendar day (`id` === `date`, `yyyy-MM-dd`). */
export interface DayNote {
  id: string
  date: string
  text: string
  updatedAt: string
}

export interface ChatMessage {
  id: string
  role: ChatRole
  text: string
  createdAt: string
}

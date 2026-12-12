import { addDays, getDay, parseISO, startOfDay } from 'date-fns'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type {
  Block,
  BlockDraft,
  MealLog,
  MealTemplate,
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
import { uid } from '../lib/utils'

const hhmm = (value: string): number => {
  const [h, m] = value.split(':').map(Number)
  return h * 60 + m
}

const SPLIT: Array<{
  weekday: number
  splitName: string
  exercises: Array<[name: string, sets: number, reps: string]>
}> = [
  {
    weekday: 1,
    splitName: 'Push',
    exercises: [
      ['Barbell Bench Press', 4, '6-8'],
      ['Incline DB Press', 3, '8-10'],
      ['Seated Overhead Press', 3, '8-10'],
      ['Cable Fly', 3, '12-15'],
      ['Triceps Rope Pushdown', 3, '12-15'],
    ],
  },
  {
    weekday: 2,
    splitName: 'Pull',
    exercises: [
      ['Deadlift', 3, '5'],
      ['Barbell Row', 4, '8-10'],
      ['Lat Pulldown', 3, '10-12'],
      ['Face Pull', 3, '15'],
      ['Incline DB Curl', 3, '10-12'],
    ],
  },
  {
    weekday: 3,
    splitName: 'Legs',
    exercises: [
      ['Back Squat', 4, '6-8'],
      ['Romanian Deadlift', 3, '8-10'],
      ['Leg Press', 3, '10-12'],
      ['Leg Curl', 3, '12'],
      ['Standing Calf Raise', 4, '12-15'],
    ],
  },
  {
    weekday: 4,
    splitName: 'Upper',
    exercises: [
      ['Incline Bench Press', 4, '6-8'],
      ['Chest-Supported Row', 4, '8-10'],
      ['DB Lateral Raise', 3, '15'],
      ['Hammer Curl', 3, '10-12'],
      ['Skull Crusher', 3, '12'],
    ],
  },
  {
    weekday: 5,
    splitName: 'Lower',
    exercises: [
      ['Front Squat', 4, '6-8'],
      ['Hip Thrust', 3, '8-10'],
      ['Walking Lunge', 3, '10 / leg'],
      ['Seated Leg Curl', 3, '12'],
      ['Seated Calf Raise', 4, '15'],
    ],
  },
]

const WORKOUT_TEMPLATES: WorkoutTemplate[] = SPLIT.map((split) => ({
  id: `wt-${split.splitName.toLowerCase()}`,
  splitName: split.splitName,
  weekday: split.weekday,
  start: '18:00',
  durationMin: 75,
  exercises: split.exercises.map(([name, sets, reps], index) => ({
    id: `${split.splitName.toLowerCase()}-${index}`,
    name,
    sets,
    reps,
  })),
}))

const MEAL_TEMPLATES: MealTemplate[] = [
  {
    id: 'meal-breakfast',
    name: 'Breakfast',
    time: '08:00',
    calories: 620,
    protein: 42,
    items: 'Oats, eggs, banana',
  },
  {
    id: 'meal-pre-workout',
    name: 'Pre-Workout',
    time: '16:30',
    calories: 320,
    protein: 25,
    items: 'Rice cakes, whey',
  },
  {
    id: 'meal-post-workout',
    name: 'Post-Workout',
    time: '19:30',
    calories: 480,
    protein: 40,
    items: 'Chicken, rice, veg',
  },
  {
    id: 'meal-dinner',
    name: 'Dinner',
    time: '21:00',
    calories: 700,
    protein: 45,
    items: 'Salmon, potatoes, greens',
  },
]

interface StoreData {
  blocks: Block[]
  todos: Todo[]
  mealTemplates: MealTemplate[]
  mealLogs: MealLog[]
  workoutTemplates: WorkoutTemplate[]
  workoutLogs: WorkoutLog[]
  weights: WeightEntry[]
  /** Routine blocks the user deleted; prevents materialization from re-adding them. */
  deletedRoutineKeys: string[]
}

interface Actions {
  ensureDays: (days: string[]) => void
  addBlock: (draft: BlockDraft) => string
  updateBlock: (id: string, patch: Partial<Omit<Block, 'id'>>) => void
  removeBlock: (id: string) => void
  toggleBlockDone: (id: string) => void
  addTodo: (
    title: string,
    options?: { priority?: Todo['priority']; estimateMin?: number },
  ) => void
  toggleTodo: (id: string) => void
  removeTodo: (id: string) => void
  scheduleTodo: (id: string, start: string, durationMin?: number) => void
  unscheduleTodo: (id: string) => void
  autoScheduleTodo: (id: string) => void
  toggleMeal: (templateId: string, date: string) => void
  toggleSet: (templateId: string, date: string, setKey: string) => void
  logWeight: (kg: number, date: string) => void
}

type Store = StoreData & Actions

function seed(): StoreData {
  const now = new Date()
  const today = startOfDay(now)
  const key = dateKey(today)
  const nowIso = now.toISOString()

  const callTodo: Todo = {
    id: uid(),
    title: 'Call Person A',
    priority: 1,
    estimateMin: 15,
    dueDate: key,
    createdAt: nowIso,
  }
  const bugTodo: Todo = {
    id: uid(),
    title: 'Fix Project B bug',
    priority: 1,
    estimateMin: 90,
    dueDate: key,
    createdAt: nowIso,
  }

  const callBlock: Block = {
    id: uid(),
    date: key,
    title: 'Call Person A',
    category: 'call',
    start: isoAt(today, 17 * 60),
    end: isoAt(today, 17 * 60 + 30),
    status: 'scheduled',
    todoId: callTodo.id,
  }
  const bugBlock: Block = {
    id: uid(),
    date: key,
    title: 'Fix Project B bug',
    category: 'project',
    start: isoAt(today, 14 * 60),
    end: isoAt(today, 15 * 60 + 30),
    status: 'scheduled',
    todoId: bugTodo.id,
  }
  callTodo.blockId = callBlock.id
  bugTodo.blockId = bugBlock.id

  const blocks: Block[] = [
    {
      id: uid(),
      date: key,
      title: 'Deep work — Project A',
      category: 'project',
      start: isoAt(today, 9 * 60 + 30),
      end: isoAt(today, 11 * 60),
      status: now.getHours() >= 11 ? 'done' : 'scheduled',
    },
    {
      id: uid(),
      date: key,
      title: 'Standup + inbox',
      category: 'call',
      start: isoAt(today, 11 * 60 + 15),
      end: isoAt(today, 11 * 60 + 45),
      status: now.getHours() >= 12 ? 'done' : 'scheduled',
    },
    bugBlock,
    callBlock,
    {
      id: uid(),
      date: key,
      title: 'Review + plan tomorrow',
      category: 'personal',
      start: isoAt(today, 22 * 60),
      end: isoAt(today, 22 * 60 + 45),
      status: 'scheduled',
    },
  ]

  const todos: Todo[] = [
    bugTodo,
    callTodo,
    {
      id: uid(),
      title: 'Draft project README',
      priority: 2,
      estimateMin: 45,
      createdAt: nowIso,
    },
    {
      id: uid(),
      title: 'Buy protein + oats',
      priority: 3,
      estimateMin: 30,
      createdAt: nowIso,
    },
    {
      id: uid(),
      title: 'Refactor auth flow',
      priority: 2,
      estimateMin: 60,
      createdAt: nowIso,
    },
  ]

  const mealLogs: MealLog[] =
    now.getHours() >= 9
      ? [{ id: uid(), templateId: 'meal-breakfast', date: key }]
      : []

  return {
    blocks,
    todos,
    mealTemplates: MEAL_TEMPLATES,
    mealLogs,
    workoutTemplates: WORKOUT_TEMPLATES,
    workoutLogs: [],
    weights: [
      {
        id: uid(),
        date: dateKey(addDays(today, -1)),
        kg: 78.4,
      },
    ],
    deletedRoutineKeys: [],
  }
}

export const useStore = create<Store>()(
  persist(
    (set, get) => ({
      ...seed(),

      ensureDays: (days) => {
        const {
          blocks,
          deletedRoutineKeys,
          mealTemplates,
          mealLogs,
          workoutTemplates,
        } = get()
        const existing = new Set(
          blocks
            .filter((block) => block.origin)
            .map((block) => `${block.origin}|${block.date}`),
        )
        const suppressed = new Set(deletedRoutineKeys)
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
              id: uid(),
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
                id: uid(),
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
          set({ blocks: [...blocks, ...additions] })
        }
      },

      addBlock: (draft) => {
        const block: Block = {
          ...draft,
          id: uid(),
          date: dateKey(draft.start),
          status: draft.status ?? 'scheduled',
        }
        set((state) => ({ blocks: [...state.blocks, block] }))
        return block.id
      },

      updateBlock: (id, patch) => {
        set((state) => ({
          blocks: state.blocks.map((block) =>
            block.id === id
              ? {
                  ...block,
                  ...patch,
                  ...(patch.start ? { date: dateKey(patch.start) } : {}),
                }
              : block,
          ),
        }))
      },

      removeBlock: (id) => {
        set((state) => {
          const target = state.blocks.find((block) => block.id === id)
          if (!target) return state
          return {
            blocks: state.blocks.filter((block) => block.id !== id),
            todos: state.todos.map((todo) =>
              todo.blockId === id ? { ...todo, blockId: undefined } : todo,
            ),
            deletedRoutineKeys: target.origin
              ? [...state.deletedRoutineKeys, `${target.origin}|${target.date}`]
              : state.deletedRoutineKeys,
          }
        })
      },

      toggleBlockDone: (id) => {
        set((state) => {
          const target = state.blocks.find((block) => block.id === id)
          if (!target) return state
          const done = target.status !== 'done'
          return {
            blocks: state.blocks.map((block) =>
              block.id === id
                ? { ...block, status: done ? 'done' : 'scheduled' }
                : block,
            ),
            todos: target.todoId
              ? state.todos.map((todo) =>
                  todo.id === target.todoId
                    ? {
                        ...todo,
                        doneAt: done ? new Date().toISOString() : undefined,
                      }
                    : todo,
                )
              : state.todos,
          }
        })
      },

      addTodo: (title, options) => {
        const trimmed = title.trim()
        if (!trimmed) return
        const todo: Todo = {
          id: uid(),
          title: trimmed,
          priority: options?.priority ?? 2,
          estimateMin: options?.estimateMin ?? 45,
          createdAt: new Date().toISOString(),
        }
        set((state) => ({ todos: [todo, ...state.todos] }))
      },

      toggleTodo: (id) => {
        set((state) => {
          const target = state.todos.find((todo) => todo.id === id)
          if (!target) return state
          const done = !target.doneAt
          return {
            todos: state.todos.map((todo) =>
              todo.id === id
                ? { ...todo, doneAt: done ? new Date().toISOString() : undefined }
                : todo,
            ),
            blocks: target.blockId
              ? state.blocks.map((block) =>
                  block.id === target.blockId
                    ? { ...block, status: done ? 'done' : 'scheduled' }
                    : block,
                )
              : state.blocks,
          }
        })
      },

      removeTodo: (id) => {
        const target = get().todos.find((todo) => todo.id === id)
        if (target?.blockId) get().removeBlock(target.blockId)
        set((state) => ({
          todos: state.todos.filter((todo) => todo.id !== id),
        }))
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
          : undefined
        if (linked) {
          state.updateBlock(linked.id, {
            start,
            end,
            date: dateKey(start),
          })
          return
        }
        const blockId = state.addBlock({
          title: todo.title,
          category: 'project',
          start,
          end,
          todoId: todo.id,
        })
        set((current) => ({
          todos: current.todos.map((item) =>
            item.id === id ? { ...item, blockId } : item,
          ),
        }))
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
          for (let minute = startMin; minute + duration <= 23 * 60; minute += 30) {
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
        const existing = state.mealLogs.find(
          (log) => log.templateId === templateId && log.date === date,
        )
        const origin = `meal:${templateId}`
        set({
          mealLogs: existing
            ? state.mealLogs.filter((log) => log.id !== existing.id)
            : [...state.mealLogs, { id: uid(), templateId, date }],
          blocks: state.blocks.map((block) =>
            block.origin === origin && block.date === date
              ? { ...block, status: existing ? 'scheduled' : 'done' }
              : block,
          ),
        })
      },

      toggleSet: (templateId, date, setKey) => {
        set((state) => {
          const existing = state.workoutLogs.find(
            (log) => log.templateId === templateId && log.date === date,
          )
          if (!existing) {
            return {
              workoutLogs: [
                ...state.workoutLogs,
                {
                  id: uid(),
                  templateId,
                  date,
                  doneSets: [setKey],
                },
              ],
            }
          }
          return {
            workoutLogs: state.workoutLogs.map((log) =>
              log.id === existing.id
                ? {
                    ...log,
                    doneSets: log.doneSets.includes(setKey)
                      ? log.doneSets.filter((key) => key !== setKey)
                      : [...log.doneSets, setKey],
                  }
                : log,
            ),
          }
        })
      },

      logWeight: (kg, date) => {
        if (!Number.isFinite(kg) || kg <= 0) return
        set((state) => {
          const existing = state.weights.find((entry) => entry.date === date)
          return {
            weights: existing
              ? state.weights.map((entry) =>
                  entry.id === existing.id ? { ...entry, kg } : entry,
                )
              : [...state.weights, { id: uid(), date, kg }],
          }
        })
      },
    }),
    {
      name: 'dcc-store-v1',
      version: 1,
    },
  ),
)

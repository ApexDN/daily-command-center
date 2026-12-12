import { Plus, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import type { Exercise, WorkoutTemplate } from '../lib/types'
import { uid } from '../lib/utils'
import { useStore } from '../store/store'
import { Button, IconButton } from './ui'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const label =
  'text-[10px] font-semibold uppercase tracking-[0.16em] text-faint'
const field =
  'mt-1.5 w-full rounded-lg border border-edge bg-navy-elevated px-2.5 py-2 text-[12.5px] text-ink placeholder:text-faint focus:border-ice/50 focus:outline-none focus:ring-2 focus:ring-ice/10'

export function WorkoutEditor({
  initial,
  defaultWeekday,
  onClose,
  onSaved,
}: {
  initial: WorkoutTemplate | null
  defaultWeekday: number
  onClose: () => void
  onSaved: (template: WorkoutTemplate) => void
}) {
  const saveWorkoutTemplate = useStore((state) => state.saveWorkoutTemplate)
  const removeWorkoutTemplate = useStore((state) => state.removeWorkoutTemplate)

  const [splitName, setSplitName] = useState(initial?.splitName ?? '')
  const [weekday, setWeekday] = useState(initial?.weekday ?? defaultWeekday)
  const [start, setStart] = useState(initial?.start ?? '18:00')
  const [duration, setDuration] = useState(String(initial?.durationMin ?? 75))
  const [exercises, setExercises] = useState<Exercise[]>(
    initial?.exercises ?? [
      { id: uid(), name: '', sets: 3, reps: '8-10' },
    ],
  )
  const [error, setError] = useState('')

  const existing = Boolean(initial)

  const updateExercise = (id: string, patch: Partial<Exercise>) => {
    setExercises((current) =>
      current.map((exercise) =>
        exercise.id === id ? { ...exercise, ...patch } : exercise,
      ),
    )
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const trimmed = splitName.trim()
    if (!trimmed) {
      setError('Name this training day (e.g. Push).')
      return
    }
    const cleaned = exercises
      .map((exercise) => ({
        ...exercise,
        name: exercise.name.trim(),
        sets: Math.max(1, Math.min(12, Math.round(exercise.sets) || 1)),
      }))
      .filter((exercise) => exercise.name.length > 0)
    if (cleaned.length === 0) {
      setError('Add at least one exercise.')
      return
    }
    const template: WorkoutTemplate = {
      id: initial?.id ?? uid(),
      splitName: trimmed,
      weekday,
      start,
      durationMin: Math.max(15, Math.round(Number(duration) || 60)),
      exercises: cleaned,
    }
    saveWorkoutTemplate(template)
    onSaved(template)
    onClose()
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-obsidian/75 p-3 backdrop-blur-sm sm:items-center"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <form
        onSubmit={submit}
        className="scroll-thin max-h-[92svh] w-full max-w-[460px] animate-rise overflow-y-auto rounded-[16px] border border-edge bg-navy p-4 shadow-2xl shadow-black/60"
      >
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-[14px] font-semibold text-ink">
              {existing ? 'Edit training day' : 'Add training day'}
            </h2>
            <p className="mt-0.5 text-[10px] text-faint">
              Creates a calendar block for every matching weekday.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid size-7 place-items-center rounded-md text-faint transition-colors hover:bg-navy-elevated hover:text-ink"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <label className="col-span-2 block">
            <span className={label}>Split name</span>
            <input
              autoFocus
              value={splitName}
              onChange={(event) => setSplitName(event.target.value)}
              placeholder="Push"
              className={field}
            />
          </label>

          <label className="block">
            <span className={label}>Weekday</span>
            <select
              value={weekday}
              onChange={(event) => setWeekday(Number(event.target.value))}
              className={field}
            >
              {WEEKDAYS.map((day, index) => (
                <option key={day} value={index} className="bg-navy">
                  {day}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className={label}>Start</span>
            <input
              type="time"
              step={900}
              value={start}
              onChange={(event) => setStart(event.target.value)}
              className={`${field} font-mono`}
            />
          </label>

          <label className="block">
            <span className={label}>Duration</span>
            <div className="relative">
              <input
                type="number"
                min={15}
                step={15}
                value={duration}
                onChange={(event) => setDuration(event.target.value)}
                className={`${field} pr-10`}
              />
              <span className="pointer-events-none absolute right-2.5 top-[13px] text-[10px] text-faint">
                min
              </span>
            </div>
          </label>
        </div>

        <div className="mt-4 flex items-center justify-between">
          <span className={label}>Exercises</span>
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              setExercises((current) => [
                ...current,
                { id: uid(), name: '', sets: 3, reps: '8-10' },
              ])
            }
          >
            <Plus className="size-3.5" />
            Add
          </Button>
        </div>

        <div className="mt-1.5 space-y-1.5">
          {exercises.map((exercise, index) => (
            <div
              key={exercise.id}
              className="flex items-center gap-1.5 rounded-lg border border-edge/70 bg-navy-elevated/40 p-1.5"
            >
              <span className="w-4 shrink-0 text-center font-mono text-[9px] text-faint">
                {index + 1}
              </span>
              <input
                value={exercise.name}
                onChange={(event) =>
                  updateExercise(exercise.id, { name: event.target.value })
                }
                placeholder="Exercise"
                className="min-w-0 flex-1 rounded-md border border-edge bg-navy px-2 py-1.5 text-[11.5px] text-ink placeholder:text-faint focus:border-ice/50 focus:outline-none"
              />
              <input
                type="number"
                min={1}
                max={12}
                value={exercise.sets}
                onChange={(event) =>
                  updateExercise(exercise.id, {
                    sets: Number(event.target.value),
                  })
                }
                aria-label="Sets"
                className="w-11 shrink-0 rounded-md border border-edge bg-navy px-1.5 py-1.5 text-center font-mono text-[11px] text-ink focus:border-ice/50 focus:outline-none"
              />
              <input
                value={exercise.reps}
                onChange={(event) =>
                  updateExercise(exercise.id, { reps: event.target.value })
                }
                aria-label="Reps"
                placeholder="8-10"
                className="w-14 shrink-0 rounded-md border border-edge bg-navy px-1.5 py-1.5 text-center font-mono text-[11px] text-ink placeholder:text-faint focus:border-ice/50 focus:outline-none"
              />
              <IconButton
                onClick={() =>
                  setExercises((current) =>
                    current.filter((item) => item.id !== exercise.id),
                  )
                }
                aria-label="Remove exercise"
                title="Remove"
                disabled={exercises.length === 1}
                className="shrink-0 hover:text-[#fda4af]"
              >
                <Trash2 className="size-3" />
              </IconButton>
            </div>
          ))}
        </div>

        {error ? <p className="mt-2 text-[11px] text-[#fda4af]">{error}</p> : null}

        <div className="mt-4 flex items-center gap-2">
          {existing ? (
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                if (initial) removeWorkoutTemplate(initial.id)
                onClose()
              }}
            >
              <Trash2 className="size-3.5" />
              Delete day
            </Button>
          ) : null}
          <div className="ml-auto flex items-center gap-2">
            <Button size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm">
              {existing ? 'Save day' : 'Add day'}
            </Button>
          </div>
        </div>
      </form>
    </div>
  )
}

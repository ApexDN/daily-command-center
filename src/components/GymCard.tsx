
import { Check, Dumbbell, Scale } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { todayKey, todayWeekday } from '../lib/time'
import { cn } from '../lib/utils'
import { useStore } from '../store/store'
import { Button, Meter, Panel, PanelHeader } from './ui'

export function GymCard() {
  const templates = useStore((state) => state.workoutTemplates)
  const workoutLogs = useStore((state) => state.workoutLogs)
  const weights = useStore((state) => state.weights)
  const toggleSet = useStore((state) => state.toggleSet)
  const logWeight = useStore((state) => state.logWeight)

  const today = todayKey()
  const todayTemplate = templates.find(
    (template) => template.weekday === todayWeekday(),
  )
  const [selectedId, setSelectedId] = useState<string | null>(
    todayTemplate?.id ?? null,
  )
  const active = templates.find((template) => template.id === selectedId) ?? null
  const log = workoutLogs.find(
    (entry) => entry.templateId === selectedId && entry.date === today,
  )
  const doneSets = new Set(log?.doneSets ?? [])
  const totalSets =
    active?.exercises.reduce((sum, exercise) => sum + exercise.sets, 0) ?? 0
  const doneCount = doneSets.size

  const lastWeight = [...weights].sort((a, b) =>
    b.date.localeCompare(a.date),
  )[0]
  const [weight, setWeight] = useState('')

  const submitWeight = (event: FormEvent) => {
    event.preventDefault()
    const value = Number(weight)
    if (!Number.isFinite(value) || value <= 0) return
    logWeight(value, today)
    setWeight('')
  }

  return (
    <Panel className="shrink-0">
      <PanelHeader
        title="Gym"
        icon={<Dumbbell className="size-3.5" />}
        subtitle={
          active
            ? `${active.exercises.length} exercises · ${totalSets} sets`
            : 'Rest day'
        }
        right={
          active ? (
            <span className="font-mono text-[10px] text-muted">
              <span className="text-ice">{doneCount}</span>
              <span className="text-faint">/{totalSets}</span>
            </span>
          ) : null
        }
      />

      <div className="flex flex-wrap gap-1 px-3 pt-2.5">
        {templates.map((template) => {
          const isActive = template.id === selectedId
          return (
            <button
              key={template.id}
              type="button"
              onClick={() => setSelectedId(template.id)}
              className={cn(
                'rounded-md border px-2 py-1 text-[10px] font-medium transition-colors',
                isActive
                  ? 'border-ice/40 bg-ice/10 text-ice'
                  : 'border-edge bg-transparent text-faint hover:text-muted',
              )}
            >
              {template.splitName}
            </button>
          )
        })}
      </div>

      {active ? (
        <>
          <div className="px-3 pt-2.5">
            <Meter value={totalSets ? doneCount / totalSets : 0} />
          </div>

          <div className="scroll-thin mt-1 max-h-[248px] space-y-0.5 overflow-y-auto px-2 py-1.5">
            {active.exercises.map((exercise) => (
              <div
                key={exercise.id}
                className="flex items-center gap-2 rounded-lg px-1.5 py-1.5 transition-colors hover:bg-navy-elevated/50"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12px] text-ink/95">
                    {exercise.name}
                  </p>
                  <p className="text-[9.5px] text-faint">
                    {exercise.sets} × {exercise.reps}
                  </p>
                </div>
                <div className="flex shrink-0 gap-1">
                  {Array.from({ length: exercise.sets }, (_, index) => {
                    const key = `${exercise.id}:${index}`
                    const done = doneSets.has(key)
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => toggleSet(active.id, today, key)}
                        aria-label={`${exercise.name} set ${index + 1}`}
                        className={cn(
                          'grid size-[18px] place-items-center rounded-[4px] border text-[8px] font-mono transition-colors',
                          done
                            ? 'border-ice/70 bg-ice/25 text-ice'
                            : 'border-edge text-faint hover:border-ice/40 hover:text-muted',
                        )}
                      >
                        {done ? (
                          <Check className="size-2.5" strokeWidth={3.5} />
                        ) : (
                          index + 1
                        )}
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        </>
      ) : (
        <div className="px-4 py-5 text-center">
          <p className="text-[12px] text-muted">Rest and recover.</p>
          <p className="mt-1 text-[10px] leading-relaxed text-faint">
            No split scheduled today. Pick one above to log a makeup session.
          </p>
        </div>
      )}

      <form
        onSubmit={submitWeight}
        className="flex items-center gap-2 border-t border-edge/60 px-3 py-2.5"
      >
        <Scale className="size-3.5 shrink-0 text-faint" />
        <input
          type="number"
          inputMode="decimal"
          step="0.1"
          value={weight}
          onChange={(event) => setWeight(event.target.value)}
          placeholder="Body weight"
          className="w-24 min-w-0 rounded-md border border-edge bg-navy-elevated px-2 py-1 text-[11px] text-ink placeholder:text-faint focus:border-ice/50 focus:outline-none"
        />
        <span className="text-[10px] text-faint">kg</span>
        <Button type="submit" size="sm" variant="subtle" className="ml-auto">
          Log
        </Button>
        {lastWeight ? (
          <span className="text-[9.5px] text-faint">last {lastWeight.kg}kg</span>
        ) : null}
      </form>
    </Panel>
  )
}

import { Trash2, X } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import type { MealTemplate } from '../lib/types'
import { uid } from '../lib/utils'
import { useStore } from '../store/store'
import { Button } from './ui'

export function MealEditor({
  initial,
  onClose,
}: {
  initial: MealTemplate | null
  onClose: () => void
}) {
  const saveMealTemplate = useStore((state) => state.saveMealTemplate)
  const removeMealTemplate = useStore((state) => state.removeMealTemplate)

  const [name, setName] = useState(initial?.name ?? '')
  const [time, setTime] = useState(initial?.time ?? '08:00')
  const [calories, setCalories] = useState(String(initial?.calories ?? 500))
  const [protein, setProtein] = useState(String(initial?.protein ?? 30))
  const [items, setItems] = useState(initial?.items ?? '')
  const [error, setError] = useState('')

  const existing = Boolean(initial)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) {
      setError('Give the meal a name.')
      return
    }
    saveMealTemplate({
      id: initial?.id ?? uid(),
      name: trimmed,
      time: time || '08:00',
      calories: Math.max(0, Math.round(Number(calories) || 0)),
      protein: Math.max(0, Math.round(Number(protein) || 0)),
      items: items.trim(),
    })
    onClose()
  }

  const field =
    'mt-1.5 w-full rounded-lg border border-edge bg-navy-elevated px-2.5 py-2 text-[12.5px] text-ink placeholder:text-faint focus:border-ice/50 focus:outline-none focus:ring-2 focus:ring-ice/10'
  const label =
    'text-[10px] font-semibold uppercase tracking-[0.16em] text-faint'

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-obsidian/75 p-3 backdrop-blur-sm sm:items-center"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <form
        onSubmit={submit}
        className="scroll-thin max-h-[92svh] w-full max-w-[400px] animate-rise overflow-y-auto rounded-[16px] border border-edge bg-navy p-4 shadow-2xl shadow-black/60"
      >
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-[14px] font-semibold text-ink">
              {existing ? 'Edit meal' : 'Add meal'}
            </h2>
            <p className="mt-0.5 text-[10px] text-faint">
              Saves the macros and pins it to your calendar every day.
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

        <label className="block">
          <span className={label}>Name</span>
          <input
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Breakfast"
            className={field}
          />
        </label>

        <div className="mt-3 grid grid-cols-3 gap-2">
          <label className="block">
            <span className={label}>Time</span>
            <input
              type="time"
              step={900}
              value={time}
              onChange={(event) => setTime(event.target.value)}
              className={`${field} font-mono`}
            />
          </label>
          <label className="block">
            <span className={label}>Kcal</span>
            <input
              type="number"
              min={0}
              inputMode="numeric"
              value={calories}
              onChange={(event) => setCalories(event.target.value)}
              className={field}
            />
          </label>
          <label className="block">
            <span className={label}>Protein g</span>
            <input
              type="number"
              min={0}
              inputMode="numeric"
              value={protein}
              onChange={(event) => setProtein(event.target.value)}
              className={field}
            />
          </label>
        </div>

        <label className="mt-3 block">
          <span className={label}>Items</span>
          <input
            value={items}
            onChange={(event) => setItems(event.target.value)}
            placeholder="Oats, eggs, banana"
            className={field}
          />
        </label>

        {error ? <p className="mt-2 text-[11px] text-[#fda4af]">{error}</p> : null}

        <div className="mt-4 flex items-center gap-2">
          {existing ? (
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                if (initial) removeMealTemplate(initial.id)
                onClose()
              }}
            >
              <Trash2 className="size-3.5" />
              Delete
            </Button>
          ) : null}
          <div className="ml-auto flex items-center gap-2">
            <Button size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm">
              {existing ? 'Save meal' : 'Add meal'}
            </Button>
          </div>
        </div>
      </form>
    </div>
  )
}

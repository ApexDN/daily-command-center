import { Check, Trash2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { CATEGORY_META } from '../lib/theme'
import { dateInputValue, fromDateAndTime, timeInputValue } from '../lib/time'
import { CATEGORIES } from '../lib/types'
import type { BlockDraft, BlockStatus, Category } from '../lib/types'
import { cn, pad } from '../lib/utils'
import { useStore } from '../store/store'
import { Button } from './ui'

export function BlockEditor({
  initial,
  onClose,
}: {
  initial: BlockDraft
  onClose: () => void
}) {
  const addBlock = useStore((state) => state.addBlock)
  const updateBlock = useStore((state) => state.updateBlock)
  const removeBlock = useStore((state) => state.removeBlock)

  const [title, setTitle] = useState(initial.title)
  const [category, setCategory] = useState<Category>(initial.category)
  const [date, setDate] = useState(dateInputValue(initial.start))
  const [startTime, setStartTime] = useState(timeInputValue(initial.start))
  const [endTime, setEndTime] = useState(timeInputValue(initial.end))
  const [status, setStatus] = useState<BlockStatus>(
    initial.status ?? 'scheduled',
  )
  const [error, setError] = useState('')

  const existing = Boolean(initial.id)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const shiftEnd = (nextStart: string) => {
    if (nextStart < endTime) return
    const [hours, minutes] = nextStart.split(':').map(Number)
    const total = hours * 60 + minutes + 60
    setEndTime(
      `${pad(Math.floor((total % 1440) / 60))}:${pad(total % 60)}`,
    )
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const trimmed = title.trim()
    if (!trimmed) {
      setError('Give the block a title.')
      return
    }
    const start = fromDateAndTime(date, startTime)
    const end = fromDateAndTime(date, endTime)
    if (new Date(end).getTime() <= new Date(start).getTime()) {
      setError('End time must be after the start.')
      return
    }
    if (initial.id) {
      updateBlock(initial.id, {
        title: trimmed,
        category,
        start,
        end,
        status,
      })
    } else {
      addBlock({
        title: trimmed,
        category,
        start,
        end,
        status,
        todoId: initial.todoId,
      })
    }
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
        className="scroll-thin max-h-[92svh] w-full max-w-[430px] animate-rise overflow-y-auto rounded-[16px] border border-edge bg-navy p-4 shadow-2xl shadow-black/60"
      >
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-[14px] font-semibold text-ink">
              {existing ? 'Edit block' : 'New block'}
            </h2>
            <p className="mt-0.5 text-[10px] text-faint">
              {existing
                ? 'Times snap to 15 minutes on the calendar.'
                : 'Pin it to the calendar and it shows in Now & Next.'}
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
          <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-faint">
            Title
          </span>
          <input
            autoFocus
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Deep work — Project B"
            className="mt-1.5 w-full rounded-lg border border-edge bg-navy-elevated px-2.5 py-2 text-[13px] text-ink placeholder:text-faint focus:border-ice/50 focus:outline-none focus:ring-2 focus:ring-ice/10"
          />
        </label>

        <div className="mt-3">
          <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-faint">
            Category
          </span>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {CATEGORIES.map((item) => {
              const meta = CATEGORY_META[item]
              const active = category === item
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => setCategory(item)}
                  className={cn(
                    'flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] transition-colors',
                    active
                      ? meta.chip
                      : 'border-edge bg-transparent text-faint hover:text-muted',
                  )}
                >
                  <span className={cn('size-1.5 rounded-full', meta.dot)} />
                  {meta.label}
                </button>
              )
            })}
          </div>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <label className="col-span-2 block">
            <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-faint">
              Date
            </span>
            <input
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              className="mt-1.5 w-full rounded-lg border border-edge bg-navy-elevated px-2.5 py-2 text-[12.5px] text-ink focus:border-ice/50 focus:outline-none focus:ring-2 focus:ring-ice/10"
            />
          </label>

          <label className="block">
            <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-faint">
              Start
            </span>
            <input
              type="time"
              step={900}
              value={startTime}
              onChange={(event) => {
                const next = event.target.value
                setStartTime(next)
                if (next) shiftEnd(next)
              }}
              className="mt-1.5 w-full rounded-lg border border-edge bg-navy-elevated px-2.5 py-2 font-mono text-[12.5px] text-ink focus:border-ice/50 focus:outline-none focus:ring-2 focus:ring-ice/10"
            />
          </label>

          <label className="block">
            <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-faint">
              End
            </span>
            <input
              type="time"
              step={900}
              value={endTime}
              onChange={(event) => setEndTime(event.target.value)}
              className="mt-1.5 w-full rounded-lg border border-edge bg-navy-elevated px-2.5 py-2 font-mono text-[12.5px] text-ink focus:border-ice/50 focus:outline-none focus:ring-2 focus:ring-ice/10"
            />
          </label>
        </div>

        {existing ? (
          <button
            type="button"
            onClick={() =>
              setStatus((current) =>
                current === 'done' ? 'scheduled' : 'done',
              )
            }
            className={cn(
              'mt-3 flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-[12px] transition-colors',
              status === 'done'
                ? 'border-ice/30 bg-ice/[0.06] text-ice'
                : 'border-edge bg-transparent text-muted hover:text-ink',
            )}
          >
            <span
              className={cn(
                'grid size-4 place-items-center rounded-[5px] border',
                status === 'done'
                  ? 'border-ice/70 bg-ice/20 text-ice'
                  : 'border-edge text-transparent',
              )}
            >
              <Check className="size-3" strokeWidth={3} />
            </span>
            {status === 'done' ? 'Completed' : 'Mark as completed'}
          </button>
        ) : null}

        {error ? (
          <p className="mt-3 text-[11px] text-[#fda4af]">{error}</p>
        ) : null}

        <div className="mt-4 flex items-center gap-2">
          {existing ? (
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                if (initial.id) removeBlock(initial.id)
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
              {existing ? 'Save' : 'Add block'}
            </Button>
          </div>
        </div>
      </form>
    </div>
  )
}

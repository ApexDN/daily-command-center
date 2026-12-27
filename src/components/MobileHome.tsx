import { addDays, format, isSameDay, parseISO } from 'date-fns'
import { ChevronLeft, ChevronRight, MessageSquare, Plus, Sparkles, UserRound } from 'lucide-react'
import { useEffect, useMemo } from 'react'
import type { ReactNode } from 'react'
import { useNow } from '../hooks/useNow'
import { CATEGORY_META } from '../lib/theme'
import { dateKey, formatRange, weekOf } from '../lib/time'
import type { Block } from '../lib/types'
import { cn } from '../lib/utils'
import { useStore } from '../store/store'

const ACCENT = '#ff0055'

interface MobileHomeProps {
  selectedDate: string
  onSelectDate: (date: string) => void
  onEditBlock: (block: Block) => void
  onCreateOnDate: (date: string) => void
  onOpenChat: () => void
  onOpenSettings: () => void
  email: string | null
  mode: 'cloud' | 'local'
  children?: ReactNode
}

function useSubtitle(block: Block): string {
  const mealTemplates = useStore((state) => state.mealTemplates)
  const workoutTemplates = useStore((state) => state.workoutTemplates)
  return useMemo(() => {
    if (block.notes?.trim()) return block.notes.trim()
    if (block.origin?.startsWith('meal:')) {
      const meal = mealTemplates.find((item) => `meal:${item.id}` === block.origin)
      if (meal) return meal.items || `${meal.calories} kcal · ${meal.protein}g protein`
    }
    if (block.origin?.startsWith('gym:')) {
      const workout = workoutTemplates.find(
        (item) => `gym:${item.id}` === block.origin,
      )
      if (workout) {
        const sets = workout.exercises.reduce((sum, ex) => sum + ex.sets, 0)
        return `${workout.exercises.length} exercises · ${sets} sets`
      }
    }
    return `${CATEGORY_META[block.category].label} · ${formatRange(block.start, block.end)}`
  }, [block, mealTemplates, workoutTemplates])
}

function TimelineCard({
  block,
  active,
  onEdit,
}: {
  block: Block
  active: boolean
  onEdit: (block: Block) => void
}) {
  const subtitle = useSubtitle(block)
  const meta = CATEGORY_META[block.category]
  const done = block.status === 'done'

  return (
    <button
      type="button"
      onClick={() => onEdit(block)}
      aria-label={`${block.title}, ${format(parseISO(block.start), 'h:mm a')}`}
      className={cn(
        'min-w-0 flex-1 text-left transition-transform active:scale-[0.99]',
        active
          ? 'rounded-[22px] bg-[#ff0055] px-5 py-4 shadow-[0_16px_32px_-16px_rgba(255,0,85,0.65)]'
          : 'rounded-[18px] bg-[#1a0809] px-5 py-3.5',
      )}
    >
      <span className="flex items-baseline justify-between gap-3">
        <span
          className={cn(
            'text-[17px] font-bold leading-tight',
            active ? 'text-[#0d0303]' : 'text-[#eff8ff]',
            done && !active && 'text-neutral-400 line-through',
            done && active && 'line-through opacity-80',
          )}
        >
          {block.title}
        </span>
        <span
          className={cn(
            'shrink-0 text-[15px]',
            active ? 'text-[#0d0303]/80' : 'text-neutral-400',
          )}
        >
          {format(parseISO(block.start), 'h:mm a')}
        </span>
      </span>
      <span
        className={cn(
          'mt-1 block text-[15px] leading-snug line-clamp-2',
          active ? 'text-[#0d0303]/80' : 'text-neutral-400',
        )}
      >
        {subtitle}
      </span>
      {active ? (
        <span className="mt-3.5 flex items-center justify-between gap-3">
          <span className="rounded-full bg-white/25 px-2.5 py-1 text-[11px] font-medium text-[#0d0303]">
            {meta.label} · {formatRange(block.start, block.end)}
          </span>
          <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-white text-[#ff0055] shadow-sm">
            <Sparkles className="size-5" />
          </span>
        </span>
      ) : null}
    </button>
  )
}

export function MobileHome({
  selectedDate,
  onSelectDate,
  onEditBlock,
  onCreateOnDate,
  onOpenChat,
  onOpenSettings,
  email,
  mode,
  children,
}: MobileHomeProps) {
  const blocks = useStore((state) => state.blocks)
  const ensureDays = useStore((state) => state.ensureDays)
  const syncError = useStore((state) => state.syncError)
  const nowMs = useNow(30_000)
  const now = new Date(nowMs)

  const selected = parseISO(selectedDate)
  const isToday = isSameDay(selected, now)
  const week = useMemo(() => weekOf(selected), [selectedDate]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    ensureDays(week.map((day) => dateKey(day)))
  }, [week, ensureDays])

  const dayBlocks = useMemo(
    () =>
      blocks
        .filter((block) => block.date === selectedDate && block.status !== 'skipped')
        .sort((a, b) => a.start.localeCompare(b.start)),
    [blocks, selectedDate],
  )

  const activeId = useMemo(() => {
    if (dayBlocks.length === 0) return null
    if (isToday) {
      const current = dayBlocks.find(
        (block) =>
          new Date(block.start).getTime() <= nowMs &&
          nowMs < new Date(block.end).getTime() &&
          block.status !== 'done',
      )
      if (current) return current.id
      const next = dayBlocks.find(
        (block) => new Date(block.start).getTime() > nowMs && block.status !== 'done',
      )
      return next?.id ?? null
    }
    const futureDate = selected.getTime() > now.getTime()
    return futureDate ? dayBlocks[0].id : null
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayBlocks, isToday, nowMs, selectedDate])

  const shiftWeek = (direction: number) => {
    onSelectDate(dateKey(addDays(selected, direction * 7)))
  }

  const initial = email?.trim().charAt(0).toUpperCase() || null
  const syncFailed = mode === 'cloud' && Boolean(syncError)

  return (
    <div>
      {/* Header: date, title, chat + profile */}
      <div className="safe-top px-4 min-[390px]:px-6 pt-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[15px] text-zinc-400">
              {format(selected, 'MMMM d, yyyy')}
            </p>
            <h1 className="mt-1 text-[32px] min-[390px]:text-[36px] font-extrabold leading-none tracking-tight text-white">
              {isToday ? 'Today' : format(selected, 'EEEE')}
            </h1>
            <p
              className={cn(
                'mt-2 flex items-center gap-1.5 text-[11px] font-medium',
                syncFailed ? 'text-rose-500' : 'text-neutral-400',
              )}
              title={syncFailed ? (syncError ?? undefined) : undefined}
            >
              <span
                className={cn(
                  'size-1.5 rounded-full',
                  syncFailed
                    ? 'bg-rose-400'
                    : mode === 'cloud'
                      ? 'bg-[#ff0055]'
                      : 'bg-neutral-300',
                )}
              />
              {syncFailed ? 'Sync error' : mode === 'cloud' ? 'Synced' : 'Local only'}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2 pt-0.5">
            <button
              type="button"
              onClick={onOpenChat}
              aria-label="Open AI chat"
              className="grid size-10 place-items-center rounded-full border border-white/10 bg-[#1f0d10] text-zinc-400 shadow-sm transition-colors hover:text-[#ff0055]"
            >
              <MessageSquare className="size-[18px]" />
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Open settings"
              title={email ?? 'Settings'}
              className={cn(
                'grid size-10 place-items-center rounded-full text-[13px] font-bold shadow-sm transition-colors',
                initial
                  ? 'bg-[#ff0055] text-[#0d0303]'
                  : 'border border-white/10 bg-[#1f0d10] text-zinc-400',
              )}
            >
              {initial ?? <UserRound className="size-[18px]" />}
            </button>
          </div>
        </div>
      </div>

      {/* Week strip */}
      <div className="mt-5 flex items-start px-3">
        <button
          type="button"
          onClick={() => shiftWeek(-1)}
          aria-label="Previous week"
          className="mt-6 grid size-7 shrink-0 place-items-center text-zinc-600 transition-colors hover:text-zinc-400"
        >
          <ChevronLeft className="size-4" />
        </button>
        <div className="grid flex-1 grid-cols-7">
          {week.map((day) => {
            const key = dateKey(day)
            const selectedDay = key === selectedDate
            const dayIsToday = isSameDay(day, now)
            return (
              <button
                key={key}
                type="button"
                onClick={() => onSelectDate(key)}
                aria-pressed={selectedDay}
                aria-label={format(day, 'EEEE d MMMM')}
                className="flex flex-col items-center rounded-xl py-1 transition-colors"
              >
                <span
                  className={cn(
                    'text-[15px]',
                    selectedDay
                      ? 'font-semibold text-[#ff0055]'
                      : 'text-zinc-500',
                  )}
                >
                  {format(day, 'EEE')}
                </span>
                <span
                  className={cn(
                    'mt-1 text-[17px] leading-none',
                    selectedDay
                      ? 'font-semibold text-[#ff0055]'
                      : dayIsToday
                        ? 'font-semibold text-white'
                        : 'text-zinc-300',
                  )}
                >
                  {format(day, 'd')}
                </span>
                <span className="mt-1.5 grid h-2 place-items-center">
                  {selectedDay ? (
                    <span className="size-1.5 rounded-full bg-[#ff0055]" />
                  ) : dayIsToday ? (
                    <span className="size-1.5 rounded-full bg-zinc-600" />
                  ) : null}
                </span>
              </button>
            )
          })}
        </div>
        <button
          type="button"
          onClick={() => shiftWeek(1)}
          aria-label="Next week"
          className="mt-6 grid size-7 shrink-0 place-items-center text-zinc-600 transition-colors hover:text-zinc-400"
        >
          <ChevronRight className="size-4" />
        </button>
      </div>

      {/* Timeline */}
      <div className="px-4 min-[390px]:px-6 pt-3">
        {dayBlocks.length === 0 ? (
          <div className="ml-10 min-[390px]:ml-[52px] rounded-[18px] bg-[#1a0809] px-5 py-5">
            <p className="text-[17px] font-bold text-white">Nothing scheduled</p>
            <p className="mt-1 text-[15px] leading-snug text-neutral-400">
              {isToday
                ? 'Your day is clear. Tap + to plan the first block.'
                : `Nothing on ${format(selected, 'EEEE')}. Tap + to add one.`}
            </p>
            <button
              type="button"
              onClick={() => onCreateOnDate(selectedDate)}
              className="mt-3.5 inline-flex items-center gap-1.5 rounded-full bg-[#ff0055] px-4 py-2 text-[13px] font-semibold text-white shadow-[0_10px_24px_-10px_rgba(255,0,85,0.7)] transition-transform active:scale-95"
            >
              <Plus className="size-4" strokeWidth={2.6} />
              Add block
            </button>
          </div>
        ) : (
          <div className="relative">
            <div
              aria-hidden
              className="absolute bottom-6 left-[15px] top-6 w-[2px] rounded-full bg-[#bbef1f]/80"
            />
            <div className="flex flex-col gap-4">
              {dayBlocks.map((block) => {
                const active = block.id === activeId
                return (
                  <div key={block.id} className="relative flex items-start gap-4">
                    <span className="z-10 flex w-8 shrink-0 justify-center pt-5">
                      {active ? (
                        <span
                          className="grid size-[22px] place-items-center rounded-full border-2 bg-black"
                          style={{ borderColor: ACCENT }}
                        >
                          <span className="size-2.5 rounded-full bg-[#ff0055]" />
                        </span>
                      ) : (
                        <span className="size-4 rounded-full border-2 border-[#bbef1f] bg-black" />
                      )}
                    </span>
                    <TimelineCard block={block} active={active} onEdit={onEditBlock} />
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>

      {children ? <div className="space-y-4 px-4 pt-6">{children}</div> : null}
    </div>
  )
}

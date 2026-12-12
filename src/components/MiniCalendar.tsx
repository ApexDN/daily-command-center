import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  format,
  isSameDay,
  isSameMonth,
  parseISO,
  startOfMonth,
  startOfWeek,
  subMonths,
} from 'date-fns'
import { BellRing, CalendarClock, ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { CATEGORY_META } from '../lib/theme'
import { dateKey, formatRange, todayKey } from '../lib/time'
import { cn } from '../lib/utils'
import { useStore } from '../store/store'
import { Panel } from './ui'

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']

export function MiniCalendar({
  selected,
  onSelect,
}: {
  selected: string
  onSelect: (date: string) => void
}) {
  const today = todayKey()
  const [cursor, setCursor] = useState<Date>(() => parseISO(selected))

  useEffect(() => {
    const target = parseISO(selected)
    if (!isSameMonth(target, cursor)) {
      setCursor(target)
    }
    // Only react to external selection changes, not cursor paging.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected])

  const days = useMemo(() => {
    const monthStart = startOfMonth(cursor)
    return eachDayOfInterval({
      start: startOfWeek(monthStart, { weekStartsOn: 1 }),
      end: startOfWeek(
        new Date(
          endOfMonth(cursor).getFullYear(),
          endOfMonth(cursor).getMonth(),
          endOfMonth(cursor).getDate() + 7,
        ),
        { weekStartsOn: 1 },
      ),
    }).slice(0, 42)
  }, [cursor])

  const now = new Date()

  return (
    <Panel className="p-3">
      <div className="flex items-center gap-1 px-1">
        <p className="flex-1 text-[12px] font-semibold text-ink">
          {format(cursor, 'MMMM yyyy')}
        </p>
        <button
          type="button"
          aria-label="Previous month"
          onClick={() => setCursor((current) => subMonths(current, 1))}
          className="grid size-6 place-items-center rounded-md text-faint transition-colors hover:bg-navy-elevated hover:text-ink"
        >
          <ChevronLeft className="size-3.5" />
        </button>
        <button
          type="button"
          aria-label="Next month"
          onClick={() => setCursor((current) => addMonths(current, 1))}
          className="grid size-6 place-items-center rounded-md text-faint transition-colors hover:bg-navy-elevated hover:text-ink"
        >
          <ChevronRight className="size-3.5" />
        </button>
      </div>

      <div className="mt-2 grid grid-cols-7 px-1">
        {WEEKDAYS.map((day) => (
          <p
            key={day}
            className="py-1 text-center text-[9px] font-medium uppercase tracking-[0.12em] text-faint"
          >
            {day}
          </p>
        ))}
      </div>

      <div className="grid grid-cols-7 px-1">
        {days.map((day) => {
          const key = dateKey(day)
          const isSelected = key === selected
          const isToday = isSameDay(day, now)
          const inMonth = isSameMonth(day, cursor)
          return (
            <button
              key={key}
              type="button"
              aria-label={format(day, 'EEEE d MMMM yyyy')}
              aria-pressed={isSelected}
              onClick={() => onSelect(key)}
              className={cn(
                'mx-auto grid size-8 place-items-center rounded-full text-[11.5px] font-medium transition-colors',
                isSelected
                  ? 'bg-cobalt text-white shadow-[0_0_14px_rgba(37,99,235,0.45)]'
                  : isToday
                    ? 'text-ice ring-1 ring-ice/50 hover:bg-navy-elevated'
                    : inMonth
                      ? 'text-muted hover:bg-navy-elevated hover:text-ink'
                      : 'text-faint/50 hover:bg-navy-elevated',
              )}
            >
              {format(day, 'd')}
            </button>
          )
        })}
      </div>

      <button
        type="button"
        onClick={() => {
          setCursor(new Date())
          onSelect(today)
        }}
        className="mt-2 w-full rounded-lg border border-edge bg-navy-elevated/60 py-1.5 text-[10.5px] font-medium text-muted transition-colors hover:border-ice/30 hover:text-ink"
      >
        Go to today
      </button>
    </Panel>
  )
}

export function DaySelectedCard({ day }: { day: string }) {
  const blocks = useStore((state) => state.blocks)
  const settings = useStore((state) => state.settings)

  const dayBlocks = useMemo(() => {
    const nowMs = Date.now()
    const isToday = day === todayKey()
    return blocks
      .filter((block) => block.date === day && block.status !== 'skipped')
      .sort((a, b) => a.start.localeCompare(b.start))
      .map((block) => ({ block, upcoming: !isToday || Date.parse(block.start) >= nowMs }))
  }, [blocks, day])

  const next = dayBlocks.find((entry) => entry.upcoming)?.block ?? dayBlocks[0]?.block
  const maxLead = Math.max(0, ...settings.leadMinutes)
  const reminderText = !settings.remindersEnabled
    ? 'Reminders off'
    : maxLead > 0
      ? `${maxLead} min before`
      : 'At start time'

  return (
    <Panel className="p-4">
      <div className="flex items-center gap-2">
        <CalendarClock className="size-3.5 text-faint" />
        <p className="text-[9px] font-semibold uppercase tracking-[0.2em] text-faint">
          {format(parseISO(day), 'EEEE d MMM')}
        </p>
      </div>

      {next ? (
        <>
          <p className="mt-2.5 text-[15px] font-semibold leading-snug text-ink">
            {next.title}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-mono text-[11px] text-ice">
              {formatRange(next.start, next.end)}
            </span>
            <span
              className={cn(
                'rounded-full border px-1.5 py-px text-[9px] font-medium',
                CATEGORY_META[next.category].chip,
              )}
            >
              {CATEGORY_META[next.category].label}
            </span>
          </div>
          <p className="mt-2.5 flex items-center gap-1.5 text-[10.5px] text-faint">
            <BellRing className="size-3 text-ice/70" />
            Email reminder {reminderText.toLowerCase()}
          </p>

          {dayBlocks.length > 1 ? (
            <ul className="mt-3 space-y-1 border-t border-edge/70 pt-2.5">
              {dayBlocks
                .filter((entry) => entry.block.id !== next.id)
                .slice(0, 3)
                .map(({ block }) => (
                  <li
                    key={block.id}
                    className="flex items-baseline gap-2 text-[11px]"
                  >
                    <span className="font-mono text-faint">
                      {formatRange(block.start, block.end)}
                    </span>
                    <span className="truncate text-muted">{block.title}</span>
                  </li>
                ))}
            </ul>
          ) : null}
        </>
      ) : (
        <p className="mt-2 text-[11.5px] leading-relaxed text-faint">
          No blocks this day. Click a time slot on the calendar to add one.
        </p>
      )}
    </Panel>
  )
}

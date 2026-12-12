import { addDays, format, isSameDay, parseISO, startOfDay } from 'date-fns'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { DragEvent, MouseEvent, PointerEvent } from 'react'
import { useNow } from '../hooks/useNow'
import { positionBlocks } from '../lib/layout'
import { CATEGORY_META } from '../lib/theme'
import {
  DAY_END_HOUR,
  DAY_START_HOUR,
  PX_PER_MIN,
  ROW_HEIGHT,
  SNAP_MIN,
  dateKey,
  formatTime,
  heightForMinutes,
  isoAt,
  minutesOf,
  topForMinutes,
  weekOf,
} from '../lib/time'
import type { Block } from '../lib/types'
import { cn, clamp } from '../lib/utils'
import { useStore } from '../store/store'
import { IconButton, Panel } from './ui'

interface CalendarProps {
  isDesktop: boolean
  onEditBlock: (block: Block) => void
  onCreateAt: (start: string) => void
  onCreateNow: () => void
  jumpRequest?: { date: string; nonce: number } | null
}

interface DragState {
  id: string
  mode: 'move' | 'resize'
  pointerY: number
  startMin: number
  endMin: number
}

const HOURS = Array.from(
  { length: DAY_END_HOUR - DAY_START_HOUR },
  (_, index) => DAY_START_HOUR + index,
)

function snapFromOffset(offsetY: number): number {
  const raw = offsetY / PX_PER_MIN + DAY_START_HOUR * 60
  return clamp(
    Math.round(raw / SNAP_MIN) * SNAP_MIN,
    DAY_START_HOUR * 60,
    DAY_END_HOUR * 60 - SNAP_MIN,
  )
}

function BlockChip({
  block,
  lane,
  lanes,
  drag,
  deltaMin,
  onBeginDrag,
}: {
  block: Block
  lane: number
  lanes: number
  drag: DragState | null
  deltaMin: number
  onBeginDrag: (
    event: PointerEvent<HTMLElement>,
    block: Block,
    mode: 'move' | 'resize',
  ) => void
}) {
  const active = drag?.id === block.id
  const offset = active ? deltaMin : 0
  const startMin = minutesOf(block.start) + (active && drag?.mode === 'move' ? offset : 0)
  const endMin = minutesOf(block.end) + offset
  const duration = Math.max(15, endMin - startMin)
  const height = heightForMinutes(duration)
  const top = topForMinutes(startMin)
  const meta = CATEGORY_META[block.category]
  const done = block.status === 'done'

  return (
    <button
      type="button"
      onPointerDown={(event) => onBeginDrag(event, block, 'move')}
      className={cn(
        'group absolute z-10 touch-none select-none overflow-hidden rounded-lg border border-l-[3px] px-2 py-1.5 shadow-sm shadow-black/20 text-left transition-[filter,box-shadow] hover:z-20 hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ice/60',
        meta.block,
        done && 'opacity-40 saturate-50',
        active && 'z-30 shadow-lg shadow-black/40',
        active && drag?.mode === 'move' && 'cursor-grabbing',
      )}
      style={{
        top,
        height,
        left: `${(lane / lanes) * 100}%`,
        width: `calc(${100 / lanes}% - 3px)`,
        marginLeft: 1,
      }}
      aria-label={`${block.title}, ${formatTime(block.start)} to ${formatTime(block.end)}`}
    >
      <span className="flex items-baseline gap-1 font-mono text-[9px] leading-none opacity-80">
        {formatTime(block.start)}
        {height > 46 ? (
          <span className="opacity-60">– {formatTime(block.end)}</span>
        ) : null}
      </span>
      <span
        className={cn(
          'mt-1 block text-[11.5px] font-semibold leading-tight',
          height > 52 ? 'line-clamp-3' : 'line-clamp-1',
          done && 'line-through',
        )}
      >
        {block.title}
      </span>
      {height > 74 ? (
        <span className="mt-1 block text-[9px] uppercase tracking-[0.14em] opacity-60">
          {meta.label}
        </span>
      ) : null}

      <span
        role="separator"
        aria-label="Resize block"
        onPointerDown={(event) => onBeginDrag(event, block, 'resize')}
        className="absolute inset-x-0 bottom-0 flex h-2.5 cursor-ns-resize items-end justify-center opacity-0 transition-opacity group-hover:opacity-100"
      >
        <span className="mb-0.5 h-0.5 w-5 rounded-full bg-white/50" />
      </span>
    </button>
  )
}

function DayColumn({
  day,
  blocks,
  drag,
  deltaMin,
  onCreateAt,
  onDropTodo,
  onBeginDrag,
  isToday,
}: {
  day: Date
  blocks: Block[]
  drag: DragState | null
  deltaMin: number
  onCreateAt: (start: string) => void
  onDropTodo: (todoId: string, start: string) => void
  onBeginDrag: (
    event: PointerEvent<HTMLElement>,
    block: Block,
    mode: 'move' | 'resize',
  ) => void
  isToday: boolean
}) {
  const [dropMinutes, setDropMinutes] = useState<number | null>(null)
  const positioned = positionBlocks(blocks)
  const weekend = [0, 6].includes(day.getDay())

  const handleClick = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return
    const rect = event.currentTarget.getBoundingClientRect()
    onCreateAt(isoAt(day, snapFromOffset(event.clientY - rect.top)))
  }

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!event.dataTransfer.types.includes('text/plain')) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    const rect = event.currentTarget.getBoundingClientRect()
    setDropMinutes(snapFromOffset(event.clientY - rect.top))
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    const payload = event.dataTransfer.getData('text/plain')
    const rect = event.currentTarget.getBoundingClientRect()
    const minutes = snapFromOffset(event.clientY - rect.top)
    setDropMinutes(null)
    if (payload.startsWith('todo:')) {
      onDropTodo(payload.slice(5), isoAt(day, minutes))
    }
  }

  return (
    <div
      className={cn(
        'relative h-full cursor-cell border-l border-edge/60 first:border-l-0',
        weekend && 'bg-obsidian/25',
        isToday && 'bg-ice/[0.03]',
      )}
      onClick={handleClick}
      onDragOver={handleDragOver}
      onDragLeave={() => setDropMinutes(null)}
      onDrop={handleDrop}
    >
      {positioned.map(({ block, lane, lanes }) => (
        <BlockChip
          key={block.id}
          block={block}
          lane={lane}
          lanes={lanes}
          drag={drag}
          deltaMin={deltaMin}
          onBeginDrag={onBeginDrag}
        />
      ))}

      {dropMinutes !== null ? (
        <div
          className="pointer-events-none absolute inset-x-1 z-40 rounded-md border border-ice/60 bg-ice/10 px-1.5 py-1"
          style={{ top: topForMinutes(dropMinutes), height: 30 }}
        >
          <span className="font-mono text-[9px] text-ice">
            {formatTime(isoAt(day, dropMinutes))}
          </span>
        </div>
      ) : null}
    </div>
  )
}

export function Calendar({
  isDesktop,
  onEditBlock,
  onCreateAt,
  onCreateNow,
  jumpRequest = null,
}: CalendarProps) {
  const [view, setView] = useState<'day' | 'week'>('week')
  const [anchor, setAnchor] = useState<Date>(() => new Date())
  const effectiveView = isDesktop ? view : 'day'

  const days = useMemo(
    () => (effectiveView === 'week' ? weekOf(anchor) : [startOfDay(anchor)]),
    [anchor, effectiveView],
  )
  const daysSig = days.map(dateKey).join(',')

  const allBlocks = useStore((state) => state.blocks)
  const ensureDays = useStore((state) => state.ensureDays)
  const scheduleTodo = useStore((state) => state.scheduleTodo)

  useEffect(() => {
    ensureDays(daysSig.split(','))
  }, [daysSig, ensureDays])

  // Mini-calendar jumps: move the visible week/day to the requested date.
  useEffect(() => {
    if (jumpRequest) {
      setAnchor(parseISO(jumpRequest.date))
    }
  }, [jumpRequest])

  const blocks = useMemo(() => {
    const keys = new Set(daysSig.split(','))
    return allBlocks.filter((block) => keys.has(block.date))
  }, [allBlocks, daysSig])

  const nowMs = useNow(30_000)
  const now = new Date(nowMs)
  const nowMin = now.getHours() * 60 + now.getMinutes()
  const todayIndex = days.findIndex((day) => isSameDay(day, now))
  const showNowLine =
    todayIndex >= 0 &&
    nowMin >= DAY_START_HOUR * 60 &&
    nowMin <= DAY_END_HOUR * 60

  const scrollRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<DragState | null>(null)
  const deltaRef = useRef(0)
  const movedRef = useRef(false)
  const [drag, setDrag] = useState<DragState | null>(null)
  const [deltaMin, setDeltaMin] = useState(0)

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const current = new Date()
    const minutes = current.getHours() * 60 + current.getMinutes()
    const visibleToday = days.some((day) => isSameDay(day, current))
    const targetMinutes = visibleToday ? minutes - 150 : 8 * 60
    el.scrollTop = Math.max(0, targetMinutes * PX_PER_MIN)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [daysSig, effectiveView])

  const onBeginDrag = (
    event: PointerEvent<HTMLElement>,
    block: Block,
    mode: 'move' | 'resize',
  ) => {
    if (event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    const state: DragState = {
      id: block.id,
      mode,
      pointerY: event.clientY,
      startMin: minutesOf(block.start),
      endMin: minutesOf(block.end),
    }
    dragRef.current = state
    deltaRef.current = 0
    movedRef.current = false
    setDeltaMin(0)
    setDrag(state)
  }

  useEffect(() => {
    if (!drag) return

    const handleMove = (event: globalThis.PointerEvent) => {
      const raw = (event.clientY - drag.pointerY) / PX_PER_MIN
      let snapped = Math.round(raw / SNAP_MIN) * SNAP_MIN
      if (drag.mode === 'move') {
        snapped = clamp(
          snapped,
          DAY_START_HOUR * 60 - drag.startMin,
          DAY_END_HOUR * 60 - drag.endMin,
        )
      } else {
        snapped = clamp(
          snapped,
          15 - (drag.endMin - drag.startMin),
          DAY_END_HOUR * 60 - drag.endMin,
        )
      }
      deltaRef.current = snapped
      setDeltaMin(snapped)
      if (Math.abs(event.clientY - drag.pointerY) > 3) movedRef.current = true
    }

    const handleUp = () => {
      const state = dragRef.current
      const delta = deltaRef.current
      if (state) {
        const block = useStore
          .getState()
          .blocks.find((item) => item.id === state.id)
        if (block) {
          if (movedRef.current && delta !== 0) {
            const startMin = state.startMin + (state.mode === 'move' ? delta : 0)
            const endMin = state.endMin + delta
            const day = parseISO(block.date)
            useStore.getState().updateBlock(block.id, {
              start: isoAt(day, startMin),
              end: isoAt(day, endMin),
            })
          } else if (!movedRef.current && state.mode === 'move') {
            onEditBlock(block)
          }
        }
      }
      dragRef.current = null
      deltaRef.current = 0
      movedRef.current = false
      setDrag(null)
      setDeltaMin(0)
    }

    window.addEventListener('pointermove', handleMove)
    window.addEventListener('pointerup', handleUp)
    window.addEventListener('pointercancel', handleUp)
    return () => {
      window.removeEventListener('pointermove', handleMove)
      window.removeEventListener('pointerup', handleUp)
      window.removeEventListener('pointercancel', handleUp)
    }
  }, [drag, onEditBlock])

  const shift = (direction: number) => {
    setAnchor((current) =>
      addDays(current, direction * (effectiveView === 'week' ? 7 : 1)),
    )
  }

  const label =
    effectiveView === 'week'
      ? `${format(days[0], 'd MMM')} – ${format(days[days.length - 1], 'd MMM yyyy')}`
      : format(days[0], 'EEEE d MMM')

  return (
    <Panel
      className={cn(
        'flex min-h-0 flex-col overflow-hidden',
        isDesktop ? 'min-h-0 min-w-0 flex-1' : 'h-[calc(100svh-14rem)] min-h-[380px]',
      )}
    >
      <div className="flex items-center gap-2.5 border-b border-edge/70 px-3 py-2.5">
        <span className="shrink-0 rounded-md bg-cobalt px-1.5 py-1 text-[9px] font-bold uppercase tracking-[0.08em] text-white shadow-[0_0_14px_rgba(37,99,235,0.4)]">
          {format(days[0], 'MMM')}
        </span>
        <div className="min-w-0">
          <p className="truncate text-[14px] font-semibold text-ink">{label}</p>
          <p className="text-[9px] uppercase tracking-[0.16em] text-faint">
            {effectiveView === 'week' ? 'Week view' : 'Day view'}
          </p>
        </div>

        <div className="ml-auto flex items-center gap-1.5">
          {isDesktop ? (
            <div className="mr-1 flex rounded-lg border border-edge bg-navy-elevated p-0.5">
              {(['day', 'week'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setView(mode)}
                  className={cn(
                    'rounded-md px-2 py-1 text-[10px] font-medium capitalize transition-colors',
                    effectiveView === mode
                      ? 'bg-cobalt/20 text-ice shadow-[inset_0_0_0_1px_rgba(56,189,248,0.2)]'
                      : 'text-faint hover:text-muted',
                  )}
                >
                  {mode}
                </button>
              ))}
            </div>
          ) : null}

          <IconButton onClick={() => shift(-1)} aria-label="Previous">
            <ChevronLeft className="size-3.5" />
          </IconButton>
          <button
            type="button"
            onClick={() => setAnchor(new Date())}
            className="rounded-md border border-edge bg-navy-elevated px-2 py-1 text-[10px] font-medium text-muted transition-colors hover:border-ice/30 hover:text-ink"
          >
            Today
          </button>
          <IconButton onClick={() => shift(1)} aria-label="Next">
            <ChevronRight className="size-3.5" />
          </IconButton>
          <IconButton onClick={onCreateNow} aria-label="New block" title="New block">
            <Plus className="size-3.5" />
          </IconButton>
        </div>
      </div>

      <div className="flex border-b border-edge/70">
        <div className="w-11 shrink-0" />
        <div
          className="grid flex-1"
          style={{
            gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))`,
          }}
        >
          {days.map((day) => {
            const isToday = isSameDay(day, now)
            return (
              <button
                key={day.toISOString()}
                type="button"
                onClick={() => {
                  if (effectiveView === 'week') {
                    setAnchor(day)
                    setView('day')
                  }
                }}
                disabled={effectiveView !== 'week'}
                className={cn(
                  'border-l border-edge/60 px-1 py-1.5 text-center transition-colors first:border-l-0',
                  effectiveView === 'week' && 'hover:bg-navy-elevated',
                  isToday && 'bg-ice/[0.05]',
                )}
              >
                <p
                  className={cn(
                    'text-[9px] uppercase tracking-[0.14em]',
                    isToday ? 'text-ice' : 'text-faint',
                  )}
                >
                  {format(day, 'EEE')}
                </p>
                <p
                  className={cn(
                    'mt-0.5 text-[12.5px] font-medium',
                    isToday ? 'text-ink' : 'text-muted',
                  )}
                >
                  {format(day, 'd')}
                </p>
              </button>
            )
          })}
        </div>
      </div>

      <div
        ref={scrollRef}
        className="scroll-thin min-h-0 flex-1 overflow-y-auto overscroll-contain"
      >
        <div className="flex" style={{ height: (DAY_END_HOUR - DAY_START_HOUR) * ROW_HEIGHT }}>
          <div className="relative w-11 shrink-0">
            {HOURS.map((hour) => (
              <div
                key={hour}
                className="absolute right-2 font-mono text-[9px] text-faint"
                style={{ top: (hour - DAY_START_HOUR) * ROW_HEIGHT + 1 }}
              >
                {String(hour).padStart(2, '0')}:00
              </div>
            ))}
          </div>

          <div
            className="relative grid flex-1"
            style={{
              gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))`,
              backgroundImage:
                'repeating-linear-gradient(to bottom, rgba(30,41,59,0.9) 0px, rgba(30,41,59,0.9) 1px, transparent 1px, transparent 64px), repeating-linear-gradient(to bottom, rgba(30,41,59,0.35) 0px, rgba(30,41,59,0.35) 1px, transparent 1px, transparent 32px)',
            }}
          >
            {days.map((day) => {
              const key = dateKey(day)
              return (
                <DayColumn
                  key={key}
                  day={day}
                  blocks={blocks.filter((block) => block.date === key)}
                  drag={drag}
                  deltaMin={deltaMin}
                  onCreateAt={onCreateAt}
                  onDropTodo={(todoId, start) => scheduleTodo(todoId, start)}
                  onBeginDrag={onBeginDrag}
                  isToday={isSameDay(day, now)}
                />
              )
            })}

            {showNowLine ? (
              <div
                className="pointer-events-none absolute z-30"
                style={{
                  top: topForMinutes(nowMin),
                  left: `calc(${(todayIndex / days.length) * 100}% )`,
                  width: `calc(${100 / days.length}% )`,
                }}
              >
                <div className="relative h-px bg-ice/80 shadow-[0_0_10px_rgba(56,189,248,0.5)]">
                  <span className="absolute -left-11 -top-2 rounded bg-ice/15 px-1 py-0.5 font-mono text-[8.5px] text-ice">
                    {format(now, 'HH:mm')}
                  </span>
                  <span className="absolute -top-[3px] left-0 size-1.5 rounded-full bg-ice shadow-[0_0_8px_rgba(56,189,248,0.8)]" />
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between border-t border-edge/70 px-3 py-1.5 text-[9.5px] text-faint">
        <span>Drag a task in · click a slot to add</span>
        <span className="hidden sm:inline">15-min snap</span>
      </div>
    </Panel>
  )
}

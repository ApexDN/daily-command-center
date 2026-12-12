import { useMemo } from 'react'
import { useNow } from '../hooks/useNow'
import { CATEGORY_META } from '../lib/theme'
import {
  dateKey,
  formatCountdown,
  formatRange,
  formatTime,
  formatUntil,
} from '../lib/time'
import { useStore } from '../store/store'
import { cn } from '../lib/utils'

export function NowNextBanner() {
  const nowMs = useNow(1000)
  const now = new Date(nowMs)
  const key = dateKey(now)
  const blocks = useStore((state) => state.blocks)

  const timeline = useMemo(
    () =>
      blocks
        .filter(
          (block) =>
            block.date === key &&
            block.status !== 'skipped' &&
            block.status !== 'done',
        )
        .sort(
          (a, b) =>
            new Date(a.start).getTime() - new Date(b.start).getTime(),
        ),
    [blocks, key],
  )

  const current = timeline.find(
    (block) =>
      new Date(block.start).getTime() <= nowMs &&
      nowMs < new Date(block.end).getTime(),
  )
  const upcoming = timeline.filter(
    (block) => new Date(block.start).getTime() > nowMs,
  )
  const next = upcoming[0]
  const main = current ?? next
  const then = current ? next : upcoming[1]

  const target = current
    ? new Date(current.end).getTime()
    : next
      ? new Date(next.start).getTime()
      : 0

  const progress = current
    ? Math.min(
        1,
        Math.max(
          0,
          (nowMs - new Date(current.start).getTime()) /
            (new Date(current.end).getTime() -
              new Date(current.start).getTime()),
        ),
      )
    : 0

  const meta = main ? CATEGORY_META[main.category] : null

  return (
    <div className="relative shrink-0 overflow-hidden border-b border-edge/80 bg-navy/70">
      <div
        aria-hidden
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(90deg, rgba(37,99,235,0.20), rgba(13,19,34,0.1) 46%, rgba(56,189,248,0.10))',
        }}
      />
      <div className="relative flex items-center gap-3 px-3 py-2.5 sm:gap-5 sm:px-4 lg:gap-7 lg:px-5 lg:py-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span
              className={cn(
                'size-1.5 rounded-full',
                current ? 'animate-pulse-dot bg-ice' : 'bg-muted',
              )}
            />
            <span
              className={cn(
                'text-[9px] font-semibold uppercase tracking-[0.24em]',
                current ? 'text-ice' : 'text-muted',
              )}
            >
              {current ? 'Now' : next ? 'Up next' : 'Clear'}
            </span>
            {!current && next ? (
              <span className="text-[10px] text-faint">
                starts in {formatUntil(target - nowMs)}
              </span>
            ) : null}
          </div>

          {main ? (
            <>
              <p className="mt-1 truncate text-[14px] font-medium text-ink sm:text-[15px]">
                {main.title}
              </p>
              <p className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-muted">
                <span className={cn('size-1.5 rounded-full', meta?.dot)} />
                <span>{formatRange(main.start, main.end)}</span>
                <span className="text-faint">·</span>
                <span className={meta?.text}>{meta?.label}</span>
                {main.status === 'done' ? (
                  <span className="text-ice">· done</span>
                ) : null}
              </p>
            </>
          ) : (
            <>
              <p className="mt-1 text-[14px] font-medium text-ink">
                Nothing scheduled
              </p>
              <p className="mt-0.5 text-[10.5px] text-muted">
                Click an empty slot on the calendar to plan the next block.
              </p>
            </>
          )}
        </div>

        <div className="flex shrink-0 items-baseline gap-2 lg:flex-col lg:items-end lg:gap-0.5">
          <span
            className={cn(
              'font-mono text-[24px] leading-none tabular sm:text-[30px]',
              current ? 'text-ice' : 'text-ink/80',
            )}
          >
            {main ? formatCountdown(target - nowMs) : '—'}
          </span>
          <span className="text-[9px] uppercase tracking-[0.18em] text-faint">
            {current ? 'remaining' : 'to start'}
          </span>
        </div>

        <div className="hidden w-[230px] shrink-0 border-l border-edge/70 pl-5 lg:block">
          <p className="text-[9px] font-semibold uppercase tracking-[0.24em] text-faint">
            Then
          </p>
          {then ? (
            <>
              <p className="mt-1 truncate text-[12.5px] text-ink/90">
                {then.title}
              </p>
              <p className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-muted">
                <span className={cn('size-1.5 rounded-full', CATEGORY_META[then.category].dot)} />
                {formatTime(then.start)} · {CATEGORY_META[then.category].label}
              </p>
            </>
          ) : (
            <p className="mt-1.5 text-[11px] text-faint">Open runway</p>
          )}
        </div>
      </div>

      {current ? (
        <div className="absolute inset-x-0 bottom-0 h-[2px] bg-edge/40">
          <div
            className="h-full bg-gradient-to-r from-cobalt via-[#2563eb] to-ice transition-[width] duration-1000 ease-linear"
            style={{ width: `${progress * 100}%` }}
          />
        </div>
      ) : null}
    </div>
  )
}

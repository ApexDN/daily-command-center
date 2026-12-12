import { Pause, Play, RotateCcw, Timer } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { chime, unlockAudio } from '../lib/audio'
import { formatCountdown } from '../lib/time'
import { cn } from '../lib/utils'
import { Button, Panel, PanelHeader } from './ui'

const PRESETS = [60, 90, 120, 180]
const RADIUS = 52
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

export function RestTimer() {
  const [duration, setDuration] = useState(90)
  const [remaining, setRemaining] = useState(90)
  const [running, setRunning] = useState(false)
  const [finished, setFinished] = useState(false)
  const endAt = useRef(0)

  useEffect(() => {
    if (!running) return
    const tick = () => {
      const left = Math.max(0, endAt.current - Date.now())
      setRemaining(Math.ceil(left / 1000))
      if (left <= 0) {
        setRunning(false)
        setFinished(true)
        chime(2)
      }
    }
    tick()
    const id = window.setInterval(tick, 250)
    return () => window.clearInterval(id)
  }, [running])

  const start = () => {
    unlockAudio()
    setFinished(false)
    const base = remaining <= 0 ? duration : remaining
    setRemaining(base)
    endAt.current = Date.now() + base * 1000
    setRunning(true)
  }

  const pause = () => {
    const left = Math.max(0, Math.ceil((endAt.current - Date.now()) / 1000))
    setRemaining(left)
    setRunning(false)
  }

  const reset = () => {
    setRunning(false)
    setFinished(false)
    setRemaining(duration)
  }

  const choose = (seconds: number) => {
    setDuration(seconds)
    setRemaining(seconds)
    setRunning(false)
    setFinished(false)
  }

  const fraction = duration > 0 ? remaining / duration : 0
  const dashOffset = CIRCUMFERENCE * (1 - Math.min(1, Math.max(0, fraction)))

  return (
    <Panel className="shrink-0">
      <PanelHeader
        title="Rest timer"
        icon={<Timer className="size-3.5" />}
        subtitle="Between sets · survives tab switches"
      />

      <div className="flex flex-col items-center px-4 pt-4">
        <div className="relative size-[132px]">
          <svg viewBox="0 0 120 120" className="size-full -rotate-90">
            <circle
              cx="60"
              cy="60"
              r={RADIUS}
              fill="none"
              stroke="rgba(30,41,59,0.9)"
              strokeWidth="6"
            />
            <circle
              cx="60"
              cy="60"
              r={RADIUS}
              fill="none"
              stroke={finished ? '#2563eb' : '#38bdf8'}
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={CIRCUMFERENCE}
              strokeDashoffset={dashOffset}
              className="transition-[stroke-dashoffset] duration-300 ease-linear"
              style={{
                filter:
                  running || finished
                    ? 'drop-shadow(0 0 6px rgba(56,189,248,0.45))'
                    : 'none',
              }}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span
              className={cn(
                'font-mono text-[28px] leading-none tabular',
                finished ? 'text-cobalt' : 'text-ice',
              )}
            >
              {formatCountdown(remaining * 1000)}
            </span>
            <span className="mt-1 text-[9px] uppercase tracking-[0.18em] text-faint">
              {running ? 'working' : finished ? 'rest done' : 'ready'}
            </span>
          </div>
        </div>

        <div className="mt-4 flex w-full items-center justify-center gap-2">
          <Button
            variant="primary"
            size="sm"
            className="w-24"
            onClick={running ? pause : start}
          >
            {running ? (
              <>
                <Pause className="size-3.5" /> Pause
              </>
            ) : (
              <>
                <Play className="size-3.5" /> Start
              </>
            )}
          </Button>
          <Button variant="ghost" size="sm" onClick={reset} aria-label="Reset">
            <RotateCcw className="size-3.5" />
          </Button>
        </div>

        <div className="mt-3 flex w-full justify-center gap-1.5 pb-4">
          {PRESETS.map((seconds) => (
            <button
              key={seconds}
              type="button"
              onClick={() => choose(seconds)}
              className={cn(
                'rounded-md border px-2 py-1 font-mono text-[10px] transition-colors',
                duration === seconds
                  ? 'border-ice/40 bg-ice/10 text-ice'
                  : 'border-edge text-faint hover:text-muted',
              )}
            >
              {seconds}s
            </button>
          ))}
        </div>
      </div>
    </Panel>
  )
}

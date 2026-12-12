import { format } from 'date-fns'
import { Command, Plus } from 'lucide-react'
import { useNow } from '../hooks/useNow'
import { Button } from './ui'

export function TopBar({ onNewBlock }: { onNewBlock: () => void }) {
  const now = new Date(useNow(15_000))

  return (
    <header className="z-20 flex h-14 shrink-0 items-center gap-3 border-b border-edge/80 bg-obsidian/85 px-3 backdrop-blur sm:px-4 lg:px-5">
      <div className="flex items-center gap-2.5">
        <div className="grid size-8 place-items-center rounded-lg bg-cobalt/15 ring-1 ring-cobalt/40 shadow-glow-cobalt">
          <Command className="size-4 text-ice" strokeWidth={2.2} />
        </div>
        <div className="leading-tight">
          <p className="text-[12px] font-semibold tracking-[0.2em] text-ink">
            COMMAND CENTER
          </p>
          <p className="hidden text-[9px] uppercase tracking-[0.18em] text-faint sm:block">
            Personal ops · midnight obsidian
          </p>
        </div>
      </div>

      <div className="ml-auto flex items-center gap-2 sm:gap-3">
        <div className="hidden items-center gap-2 rounded-lg border border-edge bg-navy/80 px-2.5 py-1.5 sm:flex">
          <span className="text-[11px] text-muted">
            {format(now, 'EEE d MMM')}
          </span>
          <span className="h-3 w-px bg-edge" />
          <span className="font-mono text-[12px] tabular text-ink">
            {format(now, 'HH:mm')}
          </span>
        </div>
        <Button variant="primary" size="sm" onClick={onNewBlock}>
          <Plus className="size-3.5" strokeWidth={2.6} />
          <span className="hidden xs:inline">New block</span>
          <span className="xs:hidden">New</span>
        </Button>
      </div>
    </header>
  )
}

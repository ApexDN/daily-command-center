import { format } from 'date-fns'
import {
  Cloud,
  CloudOff,
  Command,
  HardDrive,
  MessageSquare,
  Plus,
  Settings,
  UserRound,
} from 'lucide-react'
import { useNow } from '../hooks/useNow'
import { useStore } from '../store/store'
import { cn } from '../lib/utils'
import { IconButton } from './ui'

export function TopBar({
  onNewBlock,
  onOpenSettings,
  onOpenChat,
  email,
  mode,
  crumb,
}: {
  onNewBlock: () => void
  onOpenSettings: () => void
  onOpenChat: () => void
  email: string | null
  mode: 'cloud' | 'local'
  crumb?: string
}) {
  const now = new Date(useNow(15_000))
  const syncError = useStore((state) => state.syncError)
  const initial = email?.trim().charAt(0).toUpperCase() || null
  const cloud = mode === 'cloud'
  const syncFailed = cloud && Boolean(syncError)

  return (
    <header className="z-20 flex h-14 shrink-0 items-center gap-3 border-b border-edge/80 bg-obsidian/85 px-3 backdrop-blur sm:px-4 lg:px-5">
      <div className="flex items-center gap-2.5 lg:hidden">
        <div className="grid size-8 place-items-center rounded-lg bg-cobalt/15 ring-1 ring-cobalt/40 shadow-glow-cobalt">
          <Command className="size-4 text-ice" strokeWidth={2.2} />
        </div>
        <div className="leading-tight">
          <p className="text-[12px] font-semibold tracking-[0.2em] text-ink">
            MERAKI
          </p>
          <p className="hidden text-[9px] uppercase tracking-[0.18em] text-faint sm:block">
            Personal ops · midnight obsidian
          </p>
        </div>
      </div>
      <p className="hidden text-[12px] text-faint lg:block">
        Meraki
        <span className="mx-1.5 text-edge">›</span>
        <span className="font-medium text-ink">{crumb ?? 'Calendar'}</span>
      </p>

      <div className="ml-auto flex items-center gap-2 sm:gap-3">
        <span
          className={cn(
            'hidden items-center gap-1.5 rounded-full border px-2 py-1 text-[9.5px] font-medium sm:flex',
            syncFailed
              ? 'border-rose-400/40 bg-rose-400/[0.08] text-rose-300'
              : cloud
                ? 'border-ice/25 bg-ice/[0.06] text-ice'
                : 'border-edge bg-navy/70 text-faint',
          )}
          title={
            syncFailed
              ? (syncError ?? undefined)
              : cloud
                ? 'Syncing to your private Firestore'
                : 'Saved in this browser only — sign in to sync everywhere'
          }
        >
          {syncFailed ? (
            <CloudOff className="size-3" />
          ) : cloud ? (
            <Cloud className="size-3" />
          ) : (
            <HardDrive className="size-3" />
          )}
          {syncFailed ? 'Sync error' : cloud ? 'Synced' : 'Local'}
        </span>

        <div className="hidden items-center gap-2 rounded-lg border border-edge bg-navy/80 px-2.5 py-1.5 md:flex">
          <span className="text-[11px] text-muted">
            {format(now, 'EEE d MMM')}
          </span>
          <span className="h-3 w-px bg-edge" />
          <span className="font-mono text-[12px] tabular text-ink">
            {format(now, 'HH:mm')}
          </span>
        </div>

        <IconButton
          onClick={onOpenChat}
          aria-label="Open AI chat"
          title="AI chat"
          className="border border-edge bg-navy/70 sm:size-8"
        >
          <MessageSquare className="size-4" />
        </IconButton>

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Open settings"
          title={email ?? 'Settings'}
          className={cn(
            'grid size-7 place-items-center rounded-full border text-[11px] font-semibold transition-colors sm:size-8',
            cloud
              ? 'border-cobalt/40 bg-cobalt/20 text-ice hover:bg-cobalt/30'
              : 'border-edge bg-navy-elevated text-muted hover:text-ink',
          )}
        >
          {initial ?? <UserRound className="size-3.5" />}
        </button>

        <IconButton
          onClick={onOpenSettings}
          aria-label="Settings"
          title="Settings"
          className="hidden sm:grid"
        >
          <Settings className="size-3.5" />
        </IconButton>

        <button
          type="button"
          onClick={onNewBlock}
          className="inline-flex h-7 items-center justify-center gap-1.5 rounded-lg bg-cobalt px-2.5 text-[11px] font-medium text-white shadow-[0_0_20px_rgba(37,99,235,0.28)] transition-colors hover:bg-[#2f6ff0] active:bg-[#1d4ed8] sm:h-8 sm:px-3"
        >
          <Plus className="size-3.5" strokeWidth={2.6} />
          <span className="hidden xs:inline">New block</span>
          <span className="xs:hidden">New</span>
        </button>
      </div>
    </header>
  )
}

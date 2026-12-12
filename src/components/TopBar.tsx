import { format } from 'date-fns'
import {
  Cloud,
  CloudOff,
  HardDrive,
  Lock,
  MessageSquare,
  Plus,
  Redo2,
  Settings,
  Undo2,
  UserRound,
} from 'lucide-react'
import { useNow } from '../hooks/useNow'
import { useStore } from '../store/store'
import { MerakiLogo } from './Logo'
import { cn } from '../lib/utils'
import { IconButton } from './ui'

export function TopBar({
  onNewBlock,
  onOpenSettings,
  onOpenChat,
  email,
  mode,
  onLock,
}: {
  onNewBlock: () => void
  onOpenSettings: () => void
  onOpenChat: () => void
  email: string | null
  mode: 'cloud' | 'local'
  onLock?: () => void
}) {
  const now = new Date(useNow(15_000))
  const syncError = useStore((state) => state.syncError)
  const pastLen = useStore((state) => state.past.length)
  const futureLen = useStore((state) => state.future.length)
  const undo = useStore((state) => state.undo)
  const redo = useStore((state) => state.redo)
  const initial = email?.trim().charAt(0).toUpperCase() || null
  const cloud = mode === 'cloud'
  const syncFailed = cloud && Boolean(syncError)

  return (
    <header className="safe-top safe-x z-20 flex min-h-14 shrink-0 items-center gap-3 border-b border-edge/80 bg-obsidian/85 px-3 pb-1 pt-1 backdrop-blur sm:px-4 lg:px-5">
      <div className="flex items-center gap-3">
        <MerakiLogo className="h-6 w-auto text-ink sm:h-7" />
        <p className="hidden text-[9px] uppercase tracking-[0.18em] text-faint md:block">
          Personal ops
        </p>
      </div>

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
          onClick={undo}
          disabled={pastLen === 0}
          aria-label="Undo"
          title="Undo (Cmd+Z)"
          className="max-sm:hidden disabled:pointer-events-none disabled:opacity-35"
        >
          <Undo2 className="size-3.5" />
        </IconButton>
        <IconButton
          onClick={redo}
          disabled={futureLen === 0}
          aria-label="Redo"
          title="Redo (Cmd+Shift+Z)"
          className="max-sm:hidden disabled:pointer-events-none disabled:opacity-35"
        >
          <Redo2 className="size-3.5" />
        </IconButton>
        {onLock ? (
          <IconButton
            onClick={onLock}
            aria-label="Lock app"
            title="Lock app"
            className="border border-edge bg-navy/70 sm:size-8"
          >
            <Lock className="size-3.5" />
          </IconButton>
        ) : null}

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

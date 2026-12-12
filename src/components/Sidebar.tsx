import {
  CalendarDays,
  Dumbbell,
  ListTodo,
  LogOut,
  MessageSquare,
  Settings,
  Utensils,
} from 'lucide-react'
import { cn } from '../lib/utils'
import { MerakiLogo } from './Logo'

export type DesktopView = 'calendar' | 'tasks' | 'meals' | 'gym'

const NAV_ITEMS: {
  id: DesktopView
  label: string
  icon: typeof CalendarDays
}[] = [
  { id: 'calendar', label: 'Calendar', icon: CalendarDays },
  { id: 'tasks', label: 'Tasks', icon: ListTodo },
  { id: 'meals', label: 'Meals', icon: Utensils },
  { id: 'gym', label: 'Gym', icon: Dumbbell },
]

export function Sidebar({
  view,
  onView,
  email,
  onOpenChat,
  onOpenSettings,
  onSignOut,
}: {
  view: DesktopView
  onView: (view: DesktopView) => void
  email: string | null
  onOpenChat: () => void
  onOpenSettings: () => void
  onSignOut: () => void
}) {
  const initial = email?.trim().charAt(0).toUpperCase() || null

  return (
    <aside className="sticky top-0 hidden h-svh w-[228px] shrink-0 flex-col border-r border-edge/80 bg-navy/50 px-3 py-4 lg:flex">
      <div className="px-2">
        <MerakiLogo className="h-6 w-auto text-ink" />
        <p className="mt-2 text-[9px] uppercase tracking-[0.22em] text-faint">
          Personal ops
        </p>
      </div>

      <nav className="mt-6 space-y-1" aria-label="Primary">
        <p className="px-2 pb-1.5 text-[9px] font-semibold uppercase tracking-[0.2em] text-faint">
          General
        </p>
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const active = view === id
          return (
            <button
              key={id}
              type="button"
              onClick={() => onView(id)}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[12.5px] font-medium transition-colors',
                active
                  ? 'bg-cobalt text-white shadow-[0_0_18px_rgba(37,99,235,0.35)]'
                  : 'text-faint hover:bg-navy-elevated hover:text-ink',
              )}
            >
              <Icon className="size-4" strokeWidth={active ? 2.4 : 2} />
              {label}
            </button>
          )
        })}
      </nav>

      <div className="mt-auto space-y-1">
        <button
          type="button"
          onClick={onOpenChat}
          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[12.5px] font-medium text-faint transition-colors hover:bg-navy-elevated hover:text-ink"
        >
          <MessageSquare className="size-4" strokeWidth={2} />
          AI Chat
        </button>
        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Settings"
          title="Settings"
          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[12.5px] font-medium text-faint transition-colors hover:bg-navy-elevated hover:text-ink"
        >
          <Settings className="size-4" strokeWidth={2} />
          Settings
        </button>

        <div className="mt-3 flex items-center gap-2.5 rounded-xl border border-edge/70 bg-navy-elevated/50 px-2.5 py-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-cobalt/20 text-[12px] font-semibold text-ice ring-1 ring-cobalt/40">
            {initial ?? 'M'}
          </span>
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block truncate text-[11.5px] font-medium text-ink">
              {email ?? 'This device'}
            </span>
            <span className="block text-[9.5px] text-faint">
              {email ? 'Synced account' : 'Local mode'}
            </span>
          </span>
          {email ? (
            <button
              type="button"
              onClick={onSignOut}
              aria-label="Sign out"
              title="Sign out"
              className="grid size-7 shrink-0 place-items-center rounded-md text-faint transition-colors hover:bg-navy-elevated hover:text-ink"
            >
              <LogOut className="size-3.5" />
            </button>
          ) : null}
        </div>
      </div>
    </aside>
  )
}

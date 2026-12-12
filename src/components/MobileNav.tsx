import { CalendarDays, Dumbbell, LayoutDashboard, Utensils } from 'lucide-react'
import { cn } from '../lib/utils'

export type Tab = 'today' | 'calendar' | 'gym' | 'meals'

const TABS = [
  { id: 'today' as const, label: 'Today', icon: LayoutDashboard },
  { id: 'calendar' as const, label: 'Calendar', icon: CalendarDays },
  { id: 'gym' as const, label: 'Gym', icon: Dumbbell },
  { id: 'meals' as const, label: 'Meals', icon: Utensils },
]

export function MobileNav({
  tab,
  onChange,
}: {
  tab: Tab
  onChange: (tab: Tab) => void
}) {
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 border-t border-edge bg-obsidian/95 backdrop-blur lg:hidden"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <div className="mx-auto grid max-w-md grid-cols-4 px-2">
        {TABS.map(({ id, label, icon: Icon }) => {
          const active = tab === id
          return (
            <button
              key={id}
              type="button"
              onClick={() => onChange(id)}
              className={cn(
                'flex flex-col items-center gap-1 py-2 text-[9px] font-medium transition-colors',
                active ? 'text-ice' : 'text-faint hover:text-muted',
              )}
            >
              <span
                className={cn(
                  'grid size-7 place-items-center rounded-lg transition-colors',
                  active && 'bg-cobalt/20 ring-1 ring-ice/20',
                )}
              >
                <Icon className="size-4" strokeWidth={active ? 2.4 : 2} />
              </span>
              {label}
            </button>
          )
        })}
      </div>
    </nav>
  )
}

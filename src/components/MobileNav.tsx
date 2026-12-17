import { CalendarDays, Clock3, Dumbbell, Plus, Utensils } from 'lucide-react'
import { cn } from '../lib/utils'

export type Tab = 'today' | 'calendar' | 'gym' | 'meals'

const TABS = [
  { id: 'today' as const, label: 'Today', icon: Clock3 },
  { id: 'calendar' as const, label: 'Calendar', icon: CalendarDays },
  { id: 'gym' as const, label: 'Gym', icon: Dumbbell },
  { id: 'meals' as const, label: 'Meals', icon: Utensils },
]

export function MobileNav({
  tab,
  onChange,
  onNew,
}: {
  tab: Tab
  onChange: (tab: Tab) => void
  onNew: () => void
}) {
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 border-t border-neutral-200/70 bg-white/95 shadow-[0_-8px_30px_rgba(15,23,42,0.06)] backdrop-blur lg:hidden"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <div className="mx-auto grid max-w-md grid-cols-5 items-start px-2 pt-1.5">
        {TABS.slice(0, 2).map(({ id, label, icon: Icon }) => {
          const active = tab === id
          return (
            <NavButton
              key={id}
              id={id}
              label={label}
              active={active}
              onClick={() => onChange(id)}
            >
              <Icon className="size-5" strokeWidth={active ? 2.4 : 2} />
            </NavButton>
          )
        })}

        <div className="flex justify-center">
          <button
            type="button"
            onClick={onNew}
            aria-label="New block"
            title="New block"
            className="-mt-7 grid size-14 place-items-center rounded-[20px] bg-[#4a97f2] text-white shadow-[0_12px_28px_-8px_rgba(74,151,242,0.65)] transition-transform active:scale-95"
          >
            <Plus className="size-7" strokeWidth={2.6} />
          </button>
        </div>

        {TABS.slice(2).map(({ id, label, icon: Icon }) => {
          const active = tab === id
          return (
            <NavButton
              key={id}
              id={id}
              label={label}
              active={active}
              onClick={() => onChange(id)}
            >
              <Icon className="size-5" strokeWidth={active ? 2.4 : 2} />
            </NavButton>
          )
        })}
      </div>
      <div className="h-1.5" />
    </nav>
  )
}

function NavButton({
  id,
  label,
  active,
  onClick,
  children,
}: {
  id: Tab
  label: string
  active: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'flex flex-col items-center gap-1 py-1 text-[10px] font-medium transition-colors',
        active ? 'text-[#4a97f2]' : 'text-neutral-400 hover:text-neutral-600',
      )}
    >
      {id === 'today' && active ? (
        <span className="grid size-8 place-items-center rounded-full bg-[#4a97f2] text-white shadow-[0_8px_18px_-6px_rgba(74,151,242,0.7)]">
          {children}
        </span>
      ) : (
        <span className="grid size-8 place-items-center">{children}</span>
      )}
      {label}
    </button>
  )
}

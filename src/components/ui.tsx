import type {
  ButtonHTMLAttributes,
  HTMLAttributes,
  ReactNode,
} from 'react'
import { cn } from '../lib/utils'

export function Panel({
  className,
  children,
  ...rest
}: HTMLAttributes<HTMLElement>) {
  return (
    <section
      className={cn(
        'rounded-[14px] border border-edge bg-navy shadow-panel',
        className,
      )}
      {...rest}
    >
      {children}
    </section>
  )
}

export function PanelHeader({
  title,
  icon,
  right,
  subtitle,
  className,
}: {
  title: string
  icon?: ReactNode
  right?: ReactNode
  subtitle?: string
  className?: string
}) {
  return (
    <div
      className={cn(
        'flex items-center gap-2.5 border-b border-edge/70 px-4 py-3',
        className,
      )}
    >
      {icon ? <span className="text-faint">{icon}</span> : null}
      <div className="min-w-0">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted">
          {title}
        </h2>
        {subtitle ? (
          <p className="mt-0.5 truncate text-[10px] text-faint">{subtitle}</p>
        ) : null}
      </div>
      {right ? <div className="ml-auto shrink-0">{right}</div> : null}
    </div>
  )
}

type ButtonVariant = 'primary' | 'ghost' | 'subtle' | 'danger'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: 'sm' | 'md'
}

const VARIANTS: Record<ButtonVariant, string> = {
  primary:
    'bg-cobalt text-[#0d0303] shadow-[0_0_20px_rgba(255,0,85,0.28)] hover:bg-[#ff4d85] active:bg-[#cc0044]',
  ghost:
    'border border-edge bg-transparent text-muted hover:border-edge/80 hover:bg-navy-elevated hover:text-ink',
  subtle:
    'border border-edge bg-navy-elevated text-ink/90 hover:border-ice/30 hover:text-ink',
  danger:
    'border border-[#fb7185]/30 bg-[#fb7185]/10 text-[#fda4af] hover:bg-[#fb7185]/20',
}

export function Button({
  variant = 'ghost',
  size = 'md',
  className,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition-colors disabled:pointer-events-none disabled:opacity-40',
        size === 'sm' ? 'h-7 px-2.5 text-[11px]' : 'h-9 px-3.5 text-[13px]',
        VARIANTS[variant],
        className,
      )}
      {...rest}
    />
  )
}

export function IconButton({
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={cn(
        'grid size-7 place-items-center rounded-md text-faint transition-colors hover:bg-navy-elevated hover:text-ink',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  )
}

export function Meter({
  value,
  className,
  tone = 'ice',
}: {
  value: number
  className?: string
  tone?: 'ice' | 'cobalt'
}) {
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100)
  return (
    <div
      className={cn(
        'h-1 w-full overflow-hidden rounded-full bg-edge/80',
        className,
      )}
    >
      <div
        className={cn(
          'h-full rounded-full transition-[width] duration-500 ease-out',
          tone === 'ice'
            ? 'bg-gradient-to-r from-ice/60 to-ice'
            : 'bg-gradient-to-r from-cobalt to-ice',
        )}
        style={{ width: `${pct}%` }}
      />
    </div>
  )
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-faint">
      {children}
    </p>
  )
}

export function EmptyHint({ children }: { children: ReactNode }) {
  return (
    <p className="px-4 py-6 text-center text-[11px] leading-relaxed text-faint">
      {children}
    </p>
  )
}

import { cn } from '../lib/utils'

/**
 * Animated Neon Luxe backdrop: three soft gradient glows (hot pink, lime,
 * and a faint pink core) slowly drifting on GPU-friendly transforms.
 * No blur filters (cheap on phones), pointer-events off, and disabled
 * under prefers-reduced-motion via the global CSS rule.
 */
export function BackgroundFX({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={cn('pointer-events-none fixed inset-0 overflow-hidden', className)}
    >
      <div
        className="animate-drift-a absolute -left-40 -top-44 h-[34rem] w-[34rem] rounded-full"
        style={{
          background:
            'radial-gradient(circle, rgba(255,0,85,0.22) 0%, rgba(255,0,85,0.08) 45%, transparent 68%)',
        }}
      />
      <div
        className="animate-drift-b absolute -bottom-52 -right-40 h-[36rem] w-[36rem] rounded-full"
        style={{
          background:
            'radial-gradient(circle, rgba(187,239,31,0.16) 0%, rgba(187,239,31,0.05) 45%, transparent 68%)',
        }}
      />
      <div
        className="animate-drift-c absolute left-1/2 top-1/3 h-80 w-80 -translate-x-1/2 rounded-full"
        style={{
          background:
            'radial-gradient(circle, rgba(255,77,133,0.10) 0%, transparent 65%)',
        }}
      />
      {/* Soft edge vignette so content stays readable at the corners */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at center, transparent 52%, rgba(13,3,3,0.5) 100%)',
        }}
      />
    </div>
  )
}

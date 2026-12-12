let context: AudioContext | null = null

/** Must be called from a user gesture (Safari/iOS policy). */
export function unlockAudio(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const Ctor = window.AudioContext
  if (!Ctor) return null
  if (!context) context = new Ctor()
  if (context.state === 'suspended') void context.resume()
  return context
}

/** Short, clean two-tone chime. No audio asset needed. */
export function chime(repeats = 2): void {
  const ctx = unlockAudio()
  if (!ctx) return
  const start = ctx.currentTime + 0.02

  for (let i = 0; i < repeats; i += 1) {
    const at = start + i * 0.3
    for (const [freq, peak] of [
      [880, 0.18],
      [1320, 0.08],
    ] as const) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.value = freq
      gain.gain.setValueAtTime(0, at)
      gain.gain.linearRampToValueAtTime(peak, at + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.24)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(at)
      osc.stop(at + 0.28)
    }
  }

  navigator.vibrate?.(120)
}

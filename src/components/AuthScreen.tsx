import {
  Cloud,
  Command,
  HardDrive,
  Laptop,
  LogIn,
  ShieldCheck,
  Smartphone,
} from 'lucide-react'
import { useState } from 'react'
import type { ReactNode } from 'react'
import { firebaseConfigured } from '../lib/firebase'
import { signInWithGoogle } from '../hooks/useAuth'
import { Button } from './ui'

export function AuthScreen({ onLocal }: { onLocal: () => void }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const handleSignIn = async () => {
    setBusy(true)
    setError('')
    try {
      await signInWithGoogle()
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Sign-in failed. Try again.',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="relative grid min-h-svh place-items-center overflow-hidden px-4 py-10">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(900px 520px at 50% -10%, rgba(37,99,235,0.18), transparent 62%), radial-gradient(760px 420px at 90% 90%, rgba(56,189,248,0.08), transparent 60%)',
        }}
      />

      <div className="relative w-full max-w-[420px] animate-rise">
        <div className="mb-5 flex items-center justify-center gap-2.5">
          <div className="grid size-10 place-items-center rounded-xl bg-cobalt/15 ring-1 ring-cobalt/40 shadow-glow-cobalt">
            <Command className="size-5 text-ice" strokeWidth={2.2} />
          </div>
          <div className="leading-tight">
            <p className="text-[13px] font-semibold tracking-[0.22em] text-ink">
              MERAKI
            </p>
            <p className="text-[9px] uppercase tracking-[0.2em] text-faint">
              Personal ops · midnight obsidian
            </p>
          </div>
        </div>

        <div className="rounded-[18px] border border-edge bg-navy/90 p-5 shadow-2xl shadow-black/50 backdrop-blur">
          <h1 className="text-[18px] font-semibold tracking-tight text-ink">
            Sign in to sync your day
          </h1>
          <p className="mt-1.5 text-[12px] leading-relaxed text-muted">
            Your first sign-in starts with an empty workspace. Everything you add
            is written to your own private Firestore subtree and shows up on
            every device.
          </p>

          <div className="mt-4 space-y-2.5">
            <Feature
              icon={<Cloud className="size-3.5" />}
              title="Real-time sync"
              body="Phone and laptop share one calendar, task list and gym log."
            />
            <Feature
              icon={<ShieldCheck className="size-3.5" />}
              title="Private by design"
              body="Security rules scope every row to your account. No shared demo data."
            />
            <Feature
              icon={<Smartphone className="size-3.5" />}
              title="Works offline"
              body="Firestore caches locally and flushes writes when you reconnect."
            />
          </div>

          {firebaseConfigured ? (
            <>
              <Button
                variant="primary"
                className="mt-5 w-full"
                onClick={handleSignIn}
                disabled={busy}
              >
                <LogIn className="size-4" />
                {busy ? 'Opening Google…' : 'Continue with Google'}
              </Button>
              {error ? (
                <p className="mt-2 text-[11px] leading-relaxed text-[#fda4af]">
                  {error}
                </p>
              ) : null}
              <p className="mt-2 text-center text-[10px] text-faint">
                Authorized domains must include this site in Firebase Auth →
                Settings.
              </p>
            </>
          ) : (
            <div className="mt-5 rounded-lg border border-[#f59e0b]/25 bg-[#f59e0b]/[0.07] px-3 py-2.5">
              <p className="text-[11px] font-medium text-[#fbbf24]">
                Firebase keys are missing from this build
              </p>
              <p className="mt-1 text-[10.5px] leading-relaxed text-muted">
                Add the <code className="text-ice">VITE_FIREBASE_*</code> values
                from your Firebase web app to <code className="text-ice">.env</code>{' '}
                and rebuild. Until then you can use this device only.
              </p>
            </div>
          )}

          <div className="mt-4 flex items-center gap-2 border-t border-edge/70 pt-3">
            <Laptop className="size-3.5 shrink-0 text-faint" />
            <p className="flex-1 text-[10px] leading-relaxed text-faint">
              No account yet? You can start on this browser and connect Firebase
              later.
            </p>
            <Button size="sm" variant="subtle" onClick={onLocal}>
              <HardDrive className="size-3.5" />
              This device
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}

function Feature({
  icon,
  title,
  body,
}: {
  icon: ReactNode
  title: string
  body: string
}) {
  return (
    <div className="flex gap-2.5 rounded-lg border border-edge/60 bg-navy-elevated/40 px-3 py-2.5">
      <span className="mt-0.5 text-ice/80">{icon}</span>
      <div>
        <p className="text-[11.5px] font-medium text-ink/90">{title}</p>
        <p className="mt-0.5 text-[10px] leading-relaxed text-faint">{body}</p>
      </div>
    </div>
  )
}

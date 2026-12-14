import { ScanFace } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { signInWithGoogle } from '../hooks/useAuth'
import { auth } from '../lib/firebase'
import {
  LOCK_RESET_KEY,
  clearLock,
  loadLock,
  verifyBiometric,
  verifyPin,
} from '../lib/lock'
import { MerakiLogo } from './Logo'
import { Button } from './ui'

export function LockScreen({
  uid,
  onUnlock,
}: {
  uid: string
  onUnlock: () => void
}) {
  const config = useMemo(() => loadLock(uid), [uid])
  const [pin, setPin] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  if (!config) return null

  const handleBiometric = async () => {
    setError('')
    setBusy(true)
    try {
      const ok = await verifyBiometric(config)
      if (ok) onUnlock()
      else setError('Face ID verification failed. Try again or use your PIN.')
    } catch (cause) {
      setError(
        cause instanceof Error && cause.message
          ? `Face ID error: ${cause.message}`
          : 'Face ID is unavailable right now. Use your PIN.',
      )
    } finally {
      setBusy(false)
    }
  }

  // Escape hatch: proving Google account ownership resets the device lock.
  const handleReset = async () => {
    setError('')
    setBusy(true)
    try {
      sessionStorage.setItem(LOCK_RESET_KEY, uid)
      const completed = await signInWithGoogle()
      if (!completed) {
        // Redirecting to Google (popup unavailable) — the lock is cleared
        // in App once the redirect sign-in lands. Do not unlock yet.
        setError('Redirecting to Google sign-in…')
        return
      }
      sessionStorage.removeItem(LOCK_RESET_KEY)
      if (auth?.currentUser && auth.currentUser.uid !== uid) {
        setError('Signed in with a different account. Use that account to continue.')
        return
      }
      clearLock()
      onUnlock()
    } catch (cause) {
      sessionStorage.removeItem(LOCK_RESET_KEY)
      setError(
        cause instanceof Error
          ? cause.message
          : 'Sign-in failed. Try again.',
      )
    } finally {
      setBusy(false)
    }
  }

  const handlePin = async (event: FormEvent) => {
    event.preventDefault()
    if (!config.pin) return
    setError('')
    setBusy(true)
    try {
      const ok = await verifyPin(pin.trim(), config.pin)
      if (ok) onUnlock()
      else {
        setError('Incorrect PIN.')
        setPin('')
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="relative grid min-h-svh place-items-center overflow-hidden px-4 py-10">
      <div className="relative w-full max-w-[360px] animate-rise">
        <div className="mb-5 flex justify-center">
          <MerakiLogo className="h-8 w-auto text-ink" />
        </div>
        <div className="rounded-[18px] border border-edge bg-navy/90 p-6 shadow-2xl shadow-black/50 backdrop-blur">
          <h1 className="text-center text-[17px] font-semibold text-ink">
            Meraki is locked
          </h1>
          <p className="mt-1.5 text-center text-[12px] leading-relaxed text-muted">
            Unlock with Face ID or your PIN to continue. Your data stays
            synced in the cloud.
          </p>

          {config.credentials.length > 0 ? (
            <Button
              variant="primary"
              className="mt-5 w-full"
              onClick={() => void handleBiometric()}
              disabled={busy}
            >
              <ScanFace className="size-4" />
              {busy ? 'Waiting for Face ID…' : 'Unlock with Face ID'}
            </Button>
          ) : null}

          {config.pin ? (
            <form onSubmit={(event) => void handlePin(event)} className="mt-4">
              <label
                htmlFor="lock-pin"
                className="text-[10px] font-semibold uppercase tracking-[0.18em] text-faint"
              >
                PIN
              </label>
              <input
                id="lock-pin"
                type="password"
                inputMode="numeric"
                autoComplete="off"
                maxLength={6}
                value={pin}
                onChange={(event) =>
                  setPin(event.target.value.replace(/\D/g, ''))
                }
                placeholder="••••••"
                className="mt-1.5 w-full rounded-lg border border-edge bg-navy-elevated px-3 py-2.5 text-center text-[15px] tracking-[0.4em] text-ink outline-none transition-colors placeholder:text-faint focus:border-ice/40"
              />
              <Button
                type="submit"
                variant={config.credentials.length > 0 ? 'subtle' : 'primary'}
                className="mt-3 w-full"
                disabled={busy || pin.length === 0}
              >
                Unlock with PIN
              </Button>
            </form>
          ) : null}

          {error ? (
            <p className="mt-3 text-center text-[11px] leading-relaxed text-[#fda4af]">
              {error}
            </p>
          ) : null}

          <button
            type="button"
            onClick={() => void handleReset()}
            disabled={busy}
            className="mt-4 w-full text-center text-[11px] font-medium text-faint underline-offset-2 transition-colors hover:text-ice hover:underline disabled:opacity-50"
          >
            Face ID not working? Sign in again to reset lock
          </button>
        </div>
      </div>
    </div>
  )
}

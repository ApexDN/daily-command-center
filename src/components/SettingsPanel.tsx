import {
  BellRing,
  Cloud,
  Download,
  HardDrive,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  Mail,
  ScanFace,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { firebaseConfigured } from '../lib/firebase'
import {
  clearLock,
  hashPin,
  loadLock,
  registerBiometric,
  saveLock,
  type LockConfig,
} from '../lib/lock'
import { todayKey } from '../lib/time'
import { cloudDelete } from '../lib/sync'
import { cn } from '../lib/utils'
import { useStore } from '../store/store'
import { Button, SectionLabel } from './ui'

const LEAD_OPTIONS = [30, 15, 10, 5, 0]

export function SettingsPanel({
  onClose,
  email,
  mode,
  onSignOut,
  onConnect,
  uid,
  onLockNow,
}: {
  onClose: () => void
  email: string | null
  mode: 'cloud' | 'local'
  onSignOut: () => void
  onConnect: () => void
  uid?: string | null
  onLockNow?: () => void
}) {
  const settings = useStore((state) => state.settings)
  const setSettings = useStore((state) => state.setSettings)
  const resetData = useStore((state) => state.resetData)
  const [emailDraft, setEmailDraft] = useState(settings.reminderEmail)
  const [confirming, setConfirming] = useState(false)
  const [lockCfg, setLockCfg] = useState<LockConfig | null>(() =>
    uid ? loadLock(uid) : null,
  )
  const [pinDraft, setPinDraft] = useState('')
  const [lockMsg, setLockMsg] = useState('')
  const [lockBusy, setLockBusy] = useState(false)
  const lockEnabled = Boolean(
    lockCfg && (lockCfg.pin || lockCfg.credentials.length > 0),
  )

  const refreshLock = () => {
    setLockCfg(uid ? loadLock(uid) : null)
  }

  const enableFaceId = async () => {
    if (!uid) return
    const current = loadLock(uid)
    if (!current?.pin) {
      setLockMsg('Set a 6-digit PIN first — that is your guaranteed way back in if Face ID ever fails. Then enable Face ID.')
      return
    }
    setLockBusy(true)
    setLockMsg('')
    try {
      const credential = await registerBiometric(uid, 'This device')
      const cfg: LockConfig = loadLock(uid) ?? {
        uid,
        credentials: [],
        idleMinutes: 0,
      }
      cfg.credentials = [
        ...cfg.credentials.filter((entry) => entry.id !== credential.id),
        credential,
      ]
      saveLock(cfg)
      refreshLock()
      setLockMsg('Face ID enabled on this device.')
    } catch (cause) {
      setLockMsg(
        cause instanceof Error ? cause.message : 'Face ID setup failed.',
      )
    } finally {
      setLockBusy(false)
    }
  }

  const enablePin = async () => {
    if (!uid) return
    if (!/^\d{6}$/.test(pinDraft)) {
      setLockMsg('PIN must be exactly 6 digits.')
      return
    }
    setLockBusy(true)
    setLockMsg('')
    try {
      const cfg: LockConfig = loadLock(uid) ?? {
        uid,
        credentials: [],
        idleMinutes: 0,
      }
      cfg.pin = await hashPin(pinDraft)
      saveLock(cfg)
      refreshLock()
      setPinDraft('')
      setLockMsg('PIN set. Meraki will lock when you reopen it.')
    } finally {
      setLockBusy(false)
    }
  }

  const removeLock = () => {
    clearLock()
    refreshLock()
    setPinDraft('')
    setLockMsg('App lock removed from this device.')
  }

  const setIdleMinutes = (minutes: number) => {
    if (!uid) return
    const cfg: LockConfig = loadLock(uid) ?? {
      uid,
      credentials: [],
      idleMinutes: minutes,
    }
    cfg.idleMinutes = minutes
    saveLock(cfg)
    refreshLock()
  }

  useEffect(() => {
    setEmailDraft(settings.reminderEmail)
  }, [settings.reminderEmail])

  const toggleLead = (minutes: number) => {
    const active = settings.leadMinutes.includes(minutes)
    const next = active
      ? settings.leadMinutes.filter((value) => value !== minutes)
      : [...settings.leadMinutes, minutes].sort((a, b) => b - a)
    setSettings({ leadMinutes: next })
  }

  const exportData = () => {
    const state = useStore.getState()
    const payload = {
      exportedAt: new Date().toISOString(),
      blocks: state.blocks,
      todos: state.todos,
      mealTemplates: state.mealTemplates,
      mealLogs: state.mealLogs,
      workoutTemplates: state.workoutTemplates,
      workoutLogs: state.workoutLogs,
      weights: state.weights,
      notes: state.notes,
      settings: state.settings,
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `meraki-${todayKey()}.json`
    anchor.click()
    URL.revokeObjectURL(url)
  }

  const wipe = () => {
    if (!confirming) {
      setConfirming(true)
      return
    }
    const state = useStore.getState()
    if (mode === 'cloud') {
      for (const block of state.blocks) cloudDelete('blocks', block.id)
      for (const todo of state.todos) cloudDelete('todos', todo.id)
      for (const meal of state.mealTemplates)
        cloudDelete('mealTemplates', meal.id)
      for (const log of state.mealLogs) cloudDelete('mealLogs', log.id)
      for (const template of state.workoutTemplates)
        cloudDelete('workoutTemplates', template.id)
      for (const log of state.workoutLogs) cloudDelete('workoutLogs', log.id)
      for (const weight of state.weights) cloudDelete('weights', weight.id)
      for (const message of state.chat) cloudDelete('chat', message.id)
      // Removing the settings doc lets the live listener recreate defaults
      // (reminders off) instead of resurrecting the old reminder config.
      cloudDelete('settings', 'main')
    }
    resetData()
    setConfirming(false)
    onClose()
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-obsidian/75 p-3 backdrop-blur-sm sm:items-center"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="scroll-thin max-h-[92svh] w-full max-w-[480px] animate-rise overflow-y-auto rounded-[16px] border border-edge bg-navy shadow-2xl shadow-black/60">
        <div className="flex items-start justify-between border-b border-edge/70 px-4 py-3.5">
          <div>
            <h2 className="text-[14px] font-semibold text-ink">Settings</h2>
            <p className="mt-0.5 text-[10px] text-faint">
              Account, email reminders and your data.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="grid size-7 place-items-center rounded-md text-faint transition-colors hover:bg-navy-elevated hover:text-ink"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="space-y-5 p-4">
          <section>
            <SectionLabel>Account</SectionLabel>
            <div className="mt-2 flex items-center gap-2.5 rounded-lg border border-edge bg-navy-elevated/40 px-3 py-2.5">
              <span
                className={cn(
                  'grid size-8 shrink-0 place-items-center rounded-full ring-1',
                  mode === 'cloud'
                    ? 'bg-cobalt/20 text-ice ring-cobalt/40'
                    : 'bg-navy-elevated text-muted ring-edge',
                )}
              >
                {mode === 'cloud' ? (
                  <Cloud className="size-4" />
                ) : (
                  <HardDrive className="size-4" />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12px] text-ink/95">
                  {mode === 'cloud'
                    ? email ?? 'Signed in'
                    : 'This device only'}
                </p>
                <p className="mt-0.5 flex items-center gap-1 text-[9.5px] text-faint">
                  <ShieldCheck className="size-3" />
                  {mode === 'cloud'
                    ? 'Synced to your private Firestore'
                    : 'Saved in this browser · no sync'}
                </p>
              </div>
              {mode === 'cloud' ? (
                <Button size="sm" variant="subtle" onClick={onSignOut}>
                  <LogOut className="size-3.5" />
                  Sign out
                </Button>
              ) : firebaseConfigured ? (
                <Button size="sm" variant="primary" onClick={onConnect}>
                  <LogIn className="size-3.5" />
                  Sync
                </Button>
              ) : null}
            </div>
            {!firebaseConfigured ? (
              <p className="mt-2 rounded-lg border border-[#f59e0b]/25 bg-[#f59e0b]/[0.06] px-2.5 py-2 text-[10px] leading-relaxed text-muted">
                Cloud sync is off because{' '}
                <code className="text-ice">VITE_FIREBASE_*</code> is missing.
                Create a Firebase web app, paste its config into{' '}
                <code className="text-ice">.env</code>, and rebuild. See{' '}
                <code className="text-ice">SETUP.md</code>.
              </p>
            ) : null}
          </section>

          <section>
            <SectionLabel>App lock</SectionLabel>
            <p className="mt-1.5 text-[10px] leading-relaxed text-faint">
              {uid
                ? 'Lock Meraki on this device with Face ID or a PIN. You stay signed in — the lock just guards casual access.'
                : 'Sign in to enable Face ID / PIN lock on this device.'}
            </p>
            {uid ? (
              <div className="mt-2.5 space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant={lockEnabled ? 'subtle' : 'primary'}
                    onClick={() => void enableFaceId()}
                    disabled={lockBusy}
                  >
                    <ScanFace className="size-3.5" />
                    {lockCfg && lockCfg.credentials.length > 0
                      ? 'Face ID on'
                      : 'Enable Face ID'}
                  </Button>
                  {lockEnabled && onLockNow ? (
                    <Button
                      size="sm"
                      variant="subtle"
                      onClick={() => {
                        onLockNow()
                        onClose()
                      }}
                    >
                      <Lock className="size-3.5" />
                      Lock now
                    </Button>
                  ) : null}
                  {lockEnabled ? (
                    <Button size="sm" variant="ghost" onClick={removeLock}>
                      Remove lock
                    </Button>
                  ) : null}
                </div>

                <div className="flex gap-2">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-edge bg-navy-elevated text-faint">
                    <KeyRound className="size-3.5" />
                  </span>
                  <input
                    type="password"
                    inputMode="numeric"
                    autoComplete="off"
                    maxLength={6}
                    value={pinDraft}
                    onChange={(event) =>
                      setPinDraft(event.target.value.replace(/\D/g, ''))
                    }
                    placeholder={lockCfg?.pin ? 'PIN set — enter new PIN' : 'New 6-digit PIN'}
                    aria-label="New 6-digit PIN"
                    className="min-w-0 flex-1 rounded-lg border border-edge bg-navy-elevated px-2.5 py-2 text-[12px] tracking-[0.3em] text-ink placeholder:text-faint focus:border-ice/50 focus:outline-none focus:ring-2 focus:ring-ice/10"
                  />
                  <Button
                    size="sm"
                    variant="subtle"
                    onClick={() => void enablePin()}
                    disabled={lockBusy || pinDraft.length === 0}
                  >
                    Set PIN
                  </Button>
                </div>

                <label className="flex items-center gap-2 text-[11px] text-muted">
                  Auto-lock after idle
                  <select
                    value={lockCfg?.idleMinutes ?? 0}
                    onChange={(event) =>
                      setIdleMinutes(Number(event.target.value))
                    }
                    className="rounded-lg border border-edge bg-navy-elevated px-2 py-1.5 text-[11px] text-ink focus:border-ice/50 focus:outline-none"
                  >
                    <option value={0}>Only when app opens</option>
                    <option value={1}>1 minute</option>
                    <option value={5}>5 minutes</option>
                    <option value={15}>15 minutes</option>
                  </select>
                </label>

                {lockMsg ? (
                  <p className="text-[10.5px] leading-relaxed text-ice">
                    {lockMsg}
                  </p>
                ) : null}
              </div>
            ) : null}
          </section>

          <section>
            <div className="flex items-center justify-between">
              <SectionLabel>Email reminders</SectionLabel>
              <button
                type="button"
                role="switch"
                aria-checked={settings.remindersEnabled}
                onClick={() =>
                  setSettings({ remindersEnabled: !settings.remindersEnabled })
                }
                className={cn(
                  'relative h-5 w-9 rounded-full border transition-colors',
                  settings.remindersEnabled
                    ? 'border-ice/50 bg-ice/30'
                    : 'border-edge bg-navy-elevated',
                )}
              >
                <span
                  className={cn(
                    'absolute top-0.5 size-3.5 rounded-full transition-all',
                    settings.remindersEnabled
                      ? 'left-[18px] bg-ice shadow-[0_0_8px_rgba(56,189,248,0.8)]'
                      : 'left-0.5 bg-faint',
                  )}
                />
              </button>
            </div>

            <p className="mt-1.5 text-[10px] leading-relaxed text-faint">
              A scheduled job checks your calendar and emails you before blocks
              start. Runs from GitHub Actions, not inside the browser.
            </p>

            <label className="mt-2.5 block">
              <span className="flex items-center gap-1.5 text-[10px] font-medium text-muted">
                <Mail className="size-3" />
                Send reminders to
              </span>
              <div className="mt-1.5 flex gap-2">
                <input
                  type="email"
                  value={emailDraft}
                  onChange={(event) => setEmailDraft(event.target.value)}
                  onBlur={() => setSettings({ reminderEmail: emailDraft.trim() })}
                  placeholder="you@example.com"
                  className="min-w-0 flex-1 rounded-lg border border-edge bg-navy-elevated px-2.5 py-2 text-[12px] text-ink placeholder:text-faint focus:border-ice/50 focus:outline-none focus:ring-2 focus:ring-ice/10"
                />
                <Button
                  size="sm"
                  variant="subtle"
                  onClick={() => setSettings({ reminderEmail: emailDraft.trim() })}
                >
                  Save
                </Button>
              </div>
            </label>

            <div className="mt-3">
              <span className="flex items-center gap-1.5 text-[10px] font-medium text-muted">
                <BellRing className="size-3" />
                Remind me
              </span>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {LEAD_OPTIONS.map((minutes) => {
                  const active = settings.leadMinutes.includes(minutes)
                  return (
                    <button
                      key={minutes}
                      type="button"
                      onClick={() => toggleLead(minutes)}
                      className={cn(
                        'rounded-full border px-2.5 py-1 font-mono text-[10px] transition-colors',
                        active
                          ? 'border-ice/40 bg-ice/10 text-ice'
                          : 'border-edge text-faint hover:text-muted',
                      )}
                    >
                      {minutes === 0 ? 'At start' : `${minutes} min before`}
                    </button>
                  )
                })}
              </div>
            </div>

            <p className="mt-2 text-[9.5px] text-faint">
              Timezone: <span className="text-muted">{settings.timezone}</span>
            </p>
          </section>

          <section>
            <SectionLabel>Your data</SectionLabel>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button size="sm" variant="subtle" onClick={exportData}>
                <Download className="size-3.5" />
                Export JSON
              </Button>
              <Button
                size="sm"
                variant={confirming ? 'danger' : 'ghost'}
                onClick={wipe}
              >
                <Trash2 className="size-3.5" />
                {confirming ? 'Tap again to erase everything' : 'Clear all data'}
              </Button>
            </div>
            <p className="mt-1.5 text-[9.5px] leading-relaxed text-faint">
              Export is a plain JSON backup. Clearing removes blocks, tasks,
              meals, gym history and chat from this account.
            </p>
          </section>
        </div>
      </div>
    </div>
  )
}

import { useEffect, useRef, useState } from 'react'
import { addDays, parseISO } from 'date-fns'
import { useAuthUser, signOutUser } from './hooks/useAuth'
import { useLocalMode } from './hooks/useLocalMode'
import { useMediaQuery } from './hooks/useMediaQuery'
import {
  connectCloud,
  disconnectCloud,
  setStoredOwner,
  storedOwner,
  uploadLocalMissing,
} from './lib/cloud'
import { firebaseConfigured } from './lib/firebase'
import { addMinutesIso, dateKey, isoAt, nextSlot, todayKey } from './lib/time'
import type { Block, BlockDraft } from './lib/types'
import { useStore } from './store/store'
import { AuthScreen } from './components/AuthScreen'
import { BlockEditor } from './components/BlockEditor'
import { Calendar } from './components/Calendar'
import { ChatPanel } from './components/ChatPanel'
import { GymCard } from './components/GymCard'
import { MealPanel } from './components/MealPanel'
import { MobileHome } from './components/MobileHome'
import { MobileNav } from './components/MobileNav'
import type { Tab } from './components/MobileNav'
import { MerakiLogo } from './components/Logo'
import { LockScreen } from './components/LockScreen'
import { LOCK_RESET_KEY, clearLock, loadLock, lockIsEnabled } from './lib/lock'
import { NowNextBanner } from './components/NowNextBanner'
import { SettingsPanel } from './components/SettingsPanel'
import { NotesPanel } from './components/NotesPanel'
import { TaskPanel } from './components/TaskPanel'
import { TopBar } from './components/TopBar'

export default function App() {
  const { user, ready } = useAuthUser()
  const { local, enable, disable } = useLocalMode()
  const isDesktop = useMediaQuery('(min-width: 1024px)')
  const [tab, setTab] = useState<Tab>('today')
  const [previewDate, setPreviewDate] = useState<string | null>(null)
  const [editor, setEditor] = useState<BlockDraft | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [chatOpen, setChatOpen] = useState(false)
  const [locked, setLocked] = useState(false)
  const ensureDays = useStore((state) => state.ensureDays)
  const templateCount = useStore(
    (state) => state.mealTemplates.length + state.workoutTemplates.length,
  )
  const connectedUid = useRef<string | null>(null)

  const uid = user?.uid ?? null
  const email = user?.email ?? null

  useEffect(() => {
    if (!uid) {
      if (connectedUid.current) {
        disconnectCloud()
        connectedUid.current = null
        setStoredOwner(null)
        useStore.getState().resetData()
      }
      return
    }
    // Token refreshes re-emit the same user; only reconnect on a real change.
    if (connectedUid.current === uid) return
    connectedUid.current = uid

    const owner = storedOwner()
    if (owner && owner !== uid) {
      // A different account previously owned this browser's cache: start
      // empty so their data can never leak into this account.
      useStore.getState().resetData()
      setStoredOwner(uid)
      return connectCloud(uid, email)
    }
    if (!owner) {
      // First sign-in on this browser: rescue any local-mode data by
      // uploading documents the cloud does not have yet, instead of wiping.
      setStoredOwner(uid)
      void uploadLocalMissing(uid, email).catch((error) => {
        console.warn('[cloud] local data merge failed', error)
      })
    }
    // Same owner (normal reload) or merge in flight: snapshots hydrate and
    // merge by id, so persisted data stays visible without a wipe.
    return connectCloud(uid, email)
  }, [uid, email])

  // App lock: lock on open when this device has Face ID / PIN configured.
  useEffect(() => {
    // Lock-screen reset via redirect sign-in (Safari): Google auth just
    // completed for this account, so drop the device lock instead of
    // bouncing straight back to the lock screen.
    if (uid && sessionStorage.getItem(LOCK_RESET_KEY) === uid) {
      sessionStorage.removeItem(LOCK_RESET_KEY)
      clearLock()
      setLocked(false)
      return
    }
    if (uid && lockIsEnabled(uid)) {
      setLocked(true)
    } else {
      setLocked(false)
    }
  }, [uid])

  // Idle auto-lock (only when the user enabled a timeout in Settings).
  useEffect(() => {
    if (!uid || locked) return
    const config = loadLock(uid)
    if (!config || config.idleMinutes <= 0) return
    if (!config.pin && config.credentials.length === 0) return
    const idleMs = config.idleMinutes * 60_000
    let timer = window.setTimeout(() => setLocked(true), idleMs)
    const arm = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setLocked(true), idleMs)
    }
    const events = ['pointerdown', 'keydown', 'touchstart'] as const
    for (const name of events) window.addEventListener(name, arm, { passive: true })
    return () => {
      window.clearTimeout(timer)
      for (const name of events) window.removeEventListener(name, arm)
    }
  }, [uid, locked])

  // Undo / redo shortcuts. Cmd+N cannot be intercepted by web pages
  // (the browser reserves it), so redo is Cmd+Shift+Z / Ctrl+Y.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!event.metaKey && !event.ctrlKey) return
      const target = event.target as HTMLElement | null
      const tag = target?.tagName
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target?.isContentEditable
      ) {
        return
      }
      const key = event.key.toLowerCase()
      if (key === 'z' && !event.shiftKey) {
        event.preventDefault()
        useStore.getState().undo()
      } else if ((key === 'z' && event.shiftKey) || key === 'y') {
        event.preventDefault()
        useStore.getState().redo()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    // Runs once for local data and again whenever cloud routines hydrate, so a
    // fresh day still gets its meal/gym blocks on another device.
    const today = new Date()
    ensureDays(
      Array.from({ length: 7 }, (_, index) =>
        dateKey(addDays(today, index)),
      ),
    )
  }, [ensureDays, templateCount])

  const openNew = (start?: string) => {
    const startIso = start ?? nextSlot(new Date())
    setEditor({
      title: '',
      category: 'project',
      start: startIso,
      end: addMinutesIso(startIso, 60),
    })
  }

  const openEdit = (block: Block) => {
    setEditor({ ...block })
  }

  if (!ready) {
    return (
      <div
        className={
          isDesktop
            ? 'grid min-h-svh place-items-center bg-obsidian'
            : 'meraki-mobile-dark grid min-h-svh place-items-center bg-obsidian'
        }
      >
        <div className="flex flex-col items-center gap-3">
          <MerakiLogo className="h-8 w-auto text-ink" />
          <p className="text-[10px] uppercase tracking-[0.2em] text-faint">
            Opening Meraki
          </p>
        </div>
      </div>
    )
  }

  if (firebaseConfigured && !user && !local) {
    return (
      <div className={isDesktop ? undefined : 'meraki-mobile-dark'}>
        <AuthScreen onLocal={enable} />
      </div>
    )
  }

  const mode: 'cloud' | 'local' = user ? 'cloud' : 'local'

  const handleConnect = () => {
    disable()
    setSettingsOpen(false)
  }

  const handleSignOut = () => {
    setSettingsOpen(false)
    void signOutUser()
  }

  if (user && locked && lockIsEnabled(user.uid)) {
    return (
      <div className={isDesktop ? undefined : 'meraki-mobile-dark'}>
        <LockScreen uid={user.uid} onUnlock={() => setLocked(false)} />
      </div>
    )
  }

  const overlays = (
    <>
      {editor ? (
        <BlockEditor
          key={`${editor.id ?? 'new'}-${editor.start}`}
          initial={editor}
          onClose={() => setEditor(null)}
        />
      ) : null}

      {settingsOpen ? (
        <SettingsPanel
          onClose={() => setSettingsOpen(false)}
          email={user?.email ?? null}
          mode={mode}
          onSignOut={handleSignOut}
          onConnect={handleConnect}
          uid={user?.uid ?? null}
          onLockNow={() => setLocked(true)}
        />
      ) : null}

      {chatOpen ? <ChatPanel onClose={() => setChatOpen(false)} /> : null}
    </>
  )

  if (!isDesktop) {
    const selectedDate = previewDate ?? todayKey()
    return (
      <div className="meraki-mobile-dark relative min-h-svh bg-black text-ink">
        <main className="relative z-10 pb-32">
          {tab === 'today' ? (
            <MobileHome
              selectedDate={selectedDate}
              onSelectDate={setPreviewDate}
              onEditBlock={openEdit}
              onCreateOnDate={(date) =>
                openNew(isoAt(parseISO(date), 9 * 60))
              }
              onOpenChat={() => setChatOpen(true)}
              onOpenSettings={() => setSettingsOpen(true)}
              email={user?.email ?? null}
              mode={mode}
            >
              <TaskPanel
                previewDate={previewDate}
                onPreviewDateChange={setPreviewDate}
                onEditBlock={openEdit}
                onCreateOnDate={(date) =>
                  openNew(isoAt(parseISO(date), 9 * 60))
                }
              />
              <NotesPanel previewDate={previewDate} />
              <MealPanel />
            </MobileHome>
          ) : null}

          {tab === 'calendar' ? (
            <div className="px-1 pt-3">
              <Calendar
                isDesktop={false}
                onEditBlock={openEdit}
                onCreateAt={(start) => openNew(start)}
                onCreateNow={() => openNew()}
                onSelectDay={setPreviewDate}
              />
            </div>
          ) : null}

          {tab === 'gym' ? (
            <div className="px-1 pt-3">
              <GymCard />
            </div>
          ) : null}

          {tab === 'meals' ? (
            <div className="px-1 pt-3">
              <MealPanel />
            </div>
          ) : null}
        </main>

        <MobileNav tab={tab} onChange={setTab} onNew={() => openNew()} />
        {overlays}
      </div>
    )
  }

  return (
    <div className="relative flex min-h-svh flex-col lg:h-svh lg:overflow-hidden">
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'radial-gradient(900px 520px at 10% -12%, rgba(37,99,235,0.14), transparent 62%), radial-gradient(760px 420px at 96% 2%, rgba(56,189,248,0.08), transparent 60%)',
        }}
      />

      <TopBar
        onNewBlock={() => openNew()}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenChat={() => setChatOpen(true)}
        email={user?.email ?? null}
        mode={mode}
        onLock={
          user && lockIsEnabled(user.uid) ? () => setLocked(true) : undefined
        }
      />
      <NowNextBanner />

      <main className="safe-x relative z-10 min-h-0 flex-1 px-3 pb-24 pt-3 lg:grid lg:grid-cols-[300px_minmax(0,1fr)_330px] lg:gap-3 lg:overflow-hidden lg:px-4 lg:pb-4 xl:grid-cols-[320px_minmax(0,1fr)_350px]">
        <aside className="hidden min-h-0 flex-col gap-3 overflow-y-auto scroll-thin pr-0.5 lg:flex">
          <TaskPanel
              previewDate={previewDate}
              onPreviewDateChange={setPreviewDate}
              onEditBlock={openEdit}
              onCreateOnDate={(date) => openNew(isoAt(parseISO(date), 9 * 60))}
            />
          <NotesPanel previewDate={previewDate} />
          <MealPanel />
        </aside>

        <section className="hidden min-h-0 lg:block">
          <Calendar
            isDesktop={isDesktop}
            onEditBlock={openEdit}
            onCreateAt={(start) => openNew(start)}
            onCreateNow={() => openNew()}
            onSelectDay={setPreviewDate}
          />
        </section>

        <aside className="hidden min-h-0 flex-col gap-3 overflow-y-auto scroll-thin pr-0.5 lg:flex">
          <GymCard />
        </aside>
      </main>

      {overlays}
    </div>
  )
}

import { Command } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { addDays } from 'date-fns'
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
import { addMinutesIso, dateKey, nextSlot } from './lib/time'
import type { Block, BlockDraft } from './lib/types'
import { useStore } from './store/store'
import { AuthScreen } from './components/AuthScreen'
import { BlockEditor } from './components/BlockEditor'
import { Calendar } from './components/Calendar'
import { ChatPanel } from './components/ChatPanel'
import { GymCard } from './components/GymCard'
import { MealPanel } from './components/MealPanel'
import { MobileNav } from './components/MobileNav'
import type { Tab } from './components/MobileNav'
import { NowNextBanner } from './components/NowNextBanner'
import { RestTimer } from './components/RestTimer'
import { SettingsPanel } from './components/SettingsPanel'
import { TaskPanel } from './components/TaskPanel'
import { TopBar } from './components/TopBar'

export default function App() {
  const { user, ready } = useAuthUser()
  const { local, enable, disable } = useLocalMode()
  const isDesktop = useMediaQuery('(min-width: 1024px)')
  const [tab, setTab] = useState<Tab>('today')
  const [editor, setEditor] = useState<BlockDraft | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [chatOpen, setChatOpen] = useState(false)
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
      <div className="grid min-h-svh place-items-center bg-obsidian">
        <div className="flex flex-col items-center gap-3">
          <div className="grid size-11 place-items-center rounded-xl bg-cobalt/15 ring-1 ring-cobalt/40 shadow-glow-cobalt">
            <Command className="size-5 text-ice" strokeWidth={2.2} />
          </div>
          <p className="text-[10px] uppercase tracking-[0.2em] text-faint">
            Opening Meraki
          </p>
        </div>
      </div>
    )
  }

  if (firebaseConfigured && !user && !local) {
    return <AuthScreen onLocal={enable} />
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
      />
      <NowNextBanner />

      <main className="relative z-10 min-h-0 flex-1 px-3 pb-24 pt-3 lg:grid lg:grid-cols-[300px_minmax(0,1fr)_330px] lg:gap-3 lg:overflow-hidden lg:px-4 lg:pb-4 xl:grid-cols-[320px_minmax(0,1fr)_350px]">
        <aside className="hidden min-h-0 flex-col gap-3 overflow-y-auto scroll-thin pr-0.5 lg:flex">
          <TaskPanel />
          <MealPanel />
        </aside>

        <section className="hidden min-h-0 lg:block">
          <Calendar
            isDesktop={isDesktop}
            onEditBlock={openEdit}
            onCreateAt={(start) => openNew(start)}
            onCreateNow={() => openNew()}
          />
        </section>

        <aside className="hidden min-h-0 flex-col gap-3 overflow-y-auto scroll-thin pr-0.5 lg:flex">
          <GymCard />
          <RestTimer />
        </aside>

        <div className="lg:hidden">
          {tab === 'today' ? (
            <div className="flex flex-col gap-3">
              <TaskPanel />
              <MealPanel />
            </div>
          ) : null}

          {tab === 'calendar' ? (
            <Calendar
              isDesktop={false}
              onEditBlock={openEdit}
              onCreateAt={(start) => openNew(start)}
              onCreateNow={() => openNew()}
            />
          ) : null}

          {tab === 'gym' ? (
            <div className="flex flex-col gap-3">
              <GymCard />
              <RestTimer />
            </div>
          ) : null}

          {tab === 'meals' ? <MealPanel /> : null}
        </div>
      </main>

      <MobileNav tab={tab} onChange={setTab} />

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
        />
      ) : null}

      {chatOpen ? <ChatPanel onClose={() => setChatOpen(false)} /> : null}
    </div>
  )
}

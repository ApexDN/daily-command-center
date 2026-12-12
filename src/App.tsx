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
import { addMinutesIso, dateKey, nextSlot, todayKey } from './lib/time'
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
import { DaySelectedCard, MiniCalendar } from './components/MiniCalendar'
import { MerakiLogo } from './components/Logo'
import { NowNextBanner } from './components/NowNextBanner'
import { SettingsPanel } from './components/SettingsPanel'
import { Sidebar, type DesktopView } from './components/Sidebar'
import { TaskPanel } from './components/TaskPanel'
import { TopBar } from './components/TopBar'

export default function App() {
  const { user, ready } = useAuthUser()
  const { local, enable, disable } = useLocalMode()
  const isDesktop = useMediaQuery('(min-width: 1024px)')
  const [tab, setTab] = useState<Tab>('today')
  const [view, setView] = useState<DesktopView>('calendar')
  const [selectedDay, setSelectedDay] = useState<string>(() => todayKey())
  const [jumpRequest, setJumpRequest] = useState<{
    date: string
    nonce: number
  } | null>(null)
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
          <MerakiLogo className="h-8 w-auto text-ink" />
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

      <Sidebar
        view={view}
        onView={setView}
        email={user?.email ?? null}
        onOpenChat={() => setChatOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onSignOut={handleSignOut}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          onNewBlock={() => openNew()}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenChat={() => setChatOpen(true)}
          email={user?.email ?? null}
          mode={mode}
          crumb={view[0].toUpperCase() + view.slice(1)}
        />
        <NowNextBanner />

        <main className="relative z-10 min-h-0 flex-1 px-3 pb-24 pt-3 lg:flex lg:min-h-0 lg:flex-col lg:overflow-hidden lg:px-4 lg:pb-4">
          {/* Desktop views (sidebar switches these) */}
          <div className="hidden min-h-0 flex-1 flex-col lg:flex">
            <div
              className={
                view === 'calendar'
                  ? 'grid min-h-0 flex-1 grid-cols-[300px_minmax(0,1fr)_320px] gap-3 xl:grid-cols-[320px_minmax(0,1fr)_340px]'
                  : 'hidden'
              }
            >
              <aside className="flex min-h-0 flex-col gap-3 overflow-y-auto scroll-thin pr-0.5">
                <MiniCalendar
                  selected={selectedDay}
                  onSelect={(day) => {
                    setSelectedDay(day)
                    setJumpRequest({ date: day, nonce: Date.now() })
                  }}
                />
                <DaySelectedCard day={selectedDay} />
                <TaskPanel />
                <MealPanel />
              </aside>

              <section className="flex min-h-0 min-w-0">
                <Calendar
                  isDesktop={isDesktop}
                  onEditBlock={openEdit}
                  onCreateAt={(start) => openNew(start)}
                  onCreateNow={() => openNew()}
                  jumpRequest={jumpRequest}
                />
              </section>

              <aside className="flex min-h-0 flex-col gap-3 overflow-y-auto scroll-thin pr-0.5">
                <GymCard />
              </aside>
            </div>

            {view === 'tasks' ? (
              <div className="mx-auto min-h-0 w-full max-w-2xl flex-1 overflow-y-auto scroll-thin">
                <TaskPanel />
              </div>
            ) : null}
            {view === 'meals' ? (
              <div className="mx-auto min-h-0 w-full max-w-2xl flex-1 overflow-y-auto scroll-thin">
                <MealPanel />
              </div>
            ) : null}
            {view === 'gym' ? (
              <div className="mx-auto min-h-0 w-full max-w-2xl flex-1 overflow-y-auto scroll-thin">
                <GymCard />
              </div>
            ) : null}
          </div>

          {/* Mobile views (bottom nav switches these) */}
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

            {tab === 'gym' ? <GymCard /> : null}

            {tab === 'meals' ? <MealPanel /> : null}
          </div>
        </main>

        <MobileNav tab={tab} onChange={setTab} />
      </div>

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

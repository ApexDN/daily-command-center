import { useEffect, useState } from 'react'
import type { Block, BlockDraft } from './lib/types'
import { addMinutesIso, nextSlot } from './lib/time'
import { useMediaQuery } from './hooks/useMediaQuery'
import { useStore } from './store/store'
import { BlockEditor } from './components/BlockEditor'
import { Calendar } from './components/Calendar'
import { GymCard } from './components/GymCard'
import { MealPanel } from './components/MealPanel'
import { MobileNav } from './components/MobileNav'
import type { Tab } from './components/MobileNav'
import { NowNextBanner } from './components/NowNextBanner'
import { RestTimer } from './components/RestTimer'
import { TaskPanel } from './components/TaskPanel'
import { TopBar } from './components/TopBar'

export default function App() {
  const isDesktop = useMediaQuery('(min-width: 1024px)')
  const [tab, setTab] = useState<Tab>('today')
  const [editor, setEditor] = useState<BlockDraft | null>(null)
  const ensureDays = useStore((state) => state.ensureDays)

  useEffect(() => {
    const now = new Date()
    const year = now.getFullYear()
    const month = String(now.getMonth() + 1).padStart(2, '0')
    const day = String(now.getDate()).padStart(2, '0')
    ensureDays([`${year}-${month}-${day}`])
  }, [ensureDays])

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

      <TopBar onNewBlock={() => openNew()} />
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
    </div>
  )
}

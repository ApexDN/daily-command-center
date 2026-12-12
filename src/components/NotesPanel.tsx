import { format, parseISO } from 'date-fns'
import { NotebookPen } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { todayKey } from '../lib/time'
import { useStore } from '../store/store'
import { Panel, PanelHeader } from './ui'

/**
 * Per-day notepad. The note follows the Tasks preview date (today when
 * "All" is selected). Typing auto-saves (debounced) to Firestore via the
 * store, so phone and laptop share the same note for the same date.
 */
export function NotesPanel({ previewDate }: { previewDate?: string | null }) {
  const effectiveDate = previewDate ?? todayKey()
  const notes = useStore((state) => state.notes)
  const setNote = useStore((state) => state.setNote)

  const savedText =
    notes.find((note) => note.date === effectiveDate)?.text ?? ''
  const [draft, setDraft] = useState(savedText)

  // Keep refs to the latest draft/date so switching dates can flush first.
  const draftRef = useRef({ date: effectiveDate, text: draft })
  draftRef.current = { date: effectiveDate, text: draft }
  const notesRef = useRef(notes)
  notesRef.current = notes

  const shownDateRef = useRef(effectiveDate)
  useEffect(() => {
    if (shownDateRef.current !== effectiveDate) {
      const previous = shownDateRef.current
      if (draftRef.current.date === previous) {
        setNote(previous, draftRef.current.text)
      }
      shownDateRef.current = effectiveDate
      setDraft(
        notesRef.current.find((note) => note.date === effectiveDate)?.text ??
          '',
      )
    }
  }, [effectiveDate, setNote])

  // Debounced auto-save for the shown date.
  useEffect(() => {
    if (draft === savedText) return
    const timer = window.setTimeout(() => {
      setNote(effectiveDate, draft)
    }, 600)
    return () => window.clearTimeout(timer)
  }, [draft, effectiveDate, savedText, setNote])

  const dirty = draft !== savedText
  const dayLabel = format(parseISO(effectiveDate), 'EEE d MMM')

  return (
    <Panel className="shrink-0">
      <PanelHeader
        title="Notes"
        icon={<NotebookPen className="size-3.5" />}
        right={
          <span className="rounded-md border border-edge bg-navy-elevated px-1.5 py-0.5 font-mono text-[10px] text-faint">
            {dayLabel}
          </span>
        }
      />
      <div className="p-3">
        <textarea
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => {
            if (draft !== savedText) setNote(effectiveDate, draft)
          }}
          rows={5}
          aria-label={`Note for ${dayLabel}`}
          placeholder={`Write a note for ${format(parseISO(effectiveDate), 'EEEE')}… anything special today?`}
          className="scroll-thin w-full resize-y rounded-lg border border-edge bg-navy-elevated px-2.5 py-2 text-[12.5px] leading-relaxed text-ink placeholder:text-faint focus:border-ice/50 focus:outline-none focus:ring-2 focus:ring-ice/10"
        />
        <p className="pt-1.5 text-[9.5px] text-faint">
          {dirty
            ? 'Saving…'
            : savedText
              ? 'Saved to this date · synced everywhere'
              : 'Auto-saves to the previewed date'}
        </p>
      </div>
    </Panel>
  )
}

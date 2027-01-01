import {
  Bot,
  Mic,
  Send,
  Square,
  Trash2,
  Undo2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { addDays, format } from 'date-fns'
import { cn } from '../lib/utils'
import { BackgroundFX } from './BackgroundFX'
import { useStore } from '../store/store'
import { executeChatActions } from '../lib/chatActions'
import type { ChatAction } from '../lib/chatActions'
import {
  speak,
  startListening,
  stopSpeaking,
  voiceInputSupported,
  unlockVoiceAudio,
  voiceOutputSupported,
  warmUpVoice,
} from '../lib/voice'
import { dateKey, todayKey } from '../lib/time'
import { auth } from '../lib/firebase'

const VOICE_PREF_KEY = 'meraki-chat-voice'

import type { Block, Lead, Todo } from '../lib/types'

/**
 * Overall suggestions generated from the user's real day — not canned
 * examples. Clashes first, then the top pending task, then what's next.
 */
function buildSuggestions(blocks: Block[], todos: Todo[], leads: Lead[] = []): string[] {
  const out: string[] = []
  const today = todayKey()
  const tomorrow = dateKey(addDays(new Date(), 1))
  const nowIso = new Date().toISOString()

  const soon = blocks
    .filter((block) => block.date === today || block.date === tomorrow)
    .sort((a, b) => a.start.localeCompare(b.start))
  const hasClash = soon.some((block, index) =>
    soon
      .slice(index + 1)
      .some((other) => block.start < other.end && other.start < block.end),
  )
  if (hasClash) {
    out.push('I have two things at the same time — decide which is more important for me')
  }

  const dueCallbacks = leads.filter(
    (lead) =>
      lead.status === 'callback' &&
      lead.nextFollowUpDate &&
      lead.nextFollowUpDate <= today,
  )
  if (dueCallbacks.length > 0) {
    out.push('Who do I need to call back today?')
  }

  const pending = todos
    .filter((todo) => !todo.doneAt)
    .sort((a, b) => a.priority - b.priority)
  const topTask = pending.find((todo) => !todo.blockId) ?? pending[0]
  if (topTask) {
    const title =
      topTask.title.length > 42 ? `${topTask.title.slice(0, 42)}…` : topTask.title
    out.push(
      topTask.blockId
        ? 'What is my most important task?'
        : `Schedule “${title}” for tomorrow`,
    )
  }

  const remainingToday = blocks.some(
    (block) => block.date === today && block.status === 'scheduled' && block.end > nowIso,
  )
  if (remainingToday) out.push('What should I do next today?')

  if (!blocks.some((block) => block.date === tomorrow)) {
    out.push('Plan my tomorrow')
  }

  for (const generic of [
    'Plan my tomorrow',
    'What is my most important task?',
    'Arrange my week',
    'Review my day',
  ]) {
    if (out.length >= 3) break
    if (!out.includes(generic)) out.push(generic)
  }
  return out.slice(0, 3)
}

interface ChatResponse {
  reply: string
  actions?: ChatAction[]
  error?: string
}

/** Build the slice of the user's day the AI is allowed to see and act on. */
function buildContext() {
  const state = useStore.getState()
  const today = todayKey()
  const horizon = dateKey(addDays(new Date(), 14))
  const when = (iso: string) => format(new Date(iso), 'yyyy-MM-dd HH:mm')
  return {
    now: new Date().toISOString(),
    today,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    blocks: state.blocks
      .filter((block) => block.date >= today && block.date <= horizon)
      .sort((a, b) => a.start.localeCompare(b.start))
      .slice(0, 80)
      .map((block) => ({
        id: block.id,
        title: block.title,
        category: block.category,
        status: block.status,
        when: `${when(block.start)} – ${format(new Date(block.end), 'HH:mm')}`,
        date: block.date,
        todoId: block.todoId,
        origin: block.origin,
      })),
    todos: state.todos.slice(0, 80).map((todo) => ({
      id: todo.id,
      title: todo.title,
      priority: todo.priority,
      estimateMin: todo.estimateMin,
      dueDate: todo.dueDate,
      done: Boolean(todo.doneAt),
      blockId: todo.blockId,
      source: todo.source,
      sourceRef: todo.sourceRef,
    })),
    leads: [...state.leads]
      .sort((a, b) =>
        (a.nextFollowUpDate ?? '9999').localeCompare(b.nextFollowUpDate ?? '9999'),
      )
      .slice(0, 60)
      .map((lead) => ({
        id: lead.id,
        businessName: lead.businessName,
        businessType: lead.businessType,
        phone: lead.phone,
        area: lead.area,
        hasWebsite: lead.hasWebsite,
        status: lead.status,
        nextFollowUpDate: lead.nextFollowUpDate,
        nextFollowUpTime: lead.nextFollowUpTime,
        followUpNote: lead.followUpNote,
      })),
    mealTemplates: state.mealTemplates.map((meal) => ({
      id: meal.id,
      name: meal.name,
      time: meal.time,
      calories: meal.calories,
      protein: meal.protein,
    })),
    workoutTemplates: state.workoutTemplates.map((workout) => ({
      id: workout.id,
      splitName: workout.splitName,
      weekday: workout.weekday,
      start: workout.start,
      durationMin: workout.durationMin,
      exercises: workout.exercises.map((exercise) => ({
        id: exercise.id,
        name: exercise.name,
        sets: exercise.sets,
        reps: exercise.reps,
      })),
    })),
    notes: state.notes
      .filter((note) => note.date >= today && note.date <= horizon)
      .map((note) => ({ date: note.date, text: note.text })),
  }
}

export function ChatPanel({ onClose }: { onClose: () => void }) {
  const chat = useStore((state) => state.chat)
  const blocks = useStore((state) => state.blocks)
  const todos = useStore((state) => state.todos)
  const leads = useStore((state) => state.leads)
  const suggestions = useMemo(
    () => buildSuggestions(blocks, todos, leads),
    [blocks, todos, leads],
  )
  const clearChat = useStore((state) => state.clearChat)
  const undo = useStore((state) => state.undo)
  const [value, setValue] = useState('')
  const [thinking, setThinking] = useState(false)
  const [listening, setListening] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showUndo, setShowUndo] = useState(false)
  const [voiceOn, setVoiceOn] = useState<boolean>(
    () => localStorage.getItem(VOICE_PREF_KEY) !== 'off',
  )
  const endRef = useRef<HTMLDivElement>(null)
  const stopListeningRef = useRef<(() => void) | null>(null)
  const voiceOnRef = useRef(voiceOn)

  useEffect(() => {
    voiceOnRef.current = voiceOn
  }, [voiceOn])

  const canListen = voiceInputSupported()
  const canSpeak = voiceOutputSupported()

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [chat.length, thinking])

  // Warm the chat + voice serverless functions so the first message is fast.
  useEffect(() => {
    warmUpVoice()
  }, [])

  useEffect(
    () => () => {
      stopListeningRef.current?.()
      stopSpeaking()
    },
    [],
  )

  const toggleVoice = () => {
    unlockVoiceAudio()
    setVoiceOn((previous) => {
      const next = !previous
      localStorage.setItem(VOICE_PREF_KEY, next ? 'on' : 'off')
      if (!next) stopSpeaking()
      return next
    })
  }

  const stopListening = () => {
    stopListeningRef.current?.()
    stopListeningRef.current = null
    setListening(false)
  }

  const sendText = async (raw: string) => {
    const text = raw.trim()
    if (!text || thinking) return
    stopSpeaking()
    stopListening()
    setError(null)
    setShowUndo(false)

    const history = [...useStore.getState().chat, { role: 'user' as const, text }]
    useStore.getState().addChatMessage(text)
    setValue('')
    setThinking(true)

    try {
      let token: string | null = null
      try {
        token = (await auth?.currentUser?.getIdToken()) ?? null
      } catch {
        token = null
      }
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          messages: history.slice(-12).map((message) => ({
            role: message.role,
            text: message.text,
          })),
          context: buildContext(),
        }),
      })
      const data = (await response.json().catch(() => ({}))) as ChatResponse
      if (!response.ok) {
        throw new Error(data.error || `AI request failed (${response.status}).`)
      }

      const result = executeChatActions(data.actions ?? [])
      let reply = data.reply?.trim() || 'Done.'
      if (result.skipped.length > 0) {
        reply += `\n(I couldn't do: ${result.skipped.join('; ')}.)`
      }
      useStore.getState().addChatMessage(reply, 'assistant')
      if (result.applied.length > 0) setShowUndo(true)
      if (voiceOnRef.current && canSpeak) speak(reply)
    } catch (sendError) {
      const message =
        sendError instanceof Error
          ? sendError.message
          : 'Something went wrong talking to the AI.'
      setError(message)
      if (voiceOnRef.current && canSpeak) speak(`Sorry. ${message}`)
    } finally {
      setThinking(false)
    }
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    unlockVoiceAudio()
    void sendText(value)
  }

  const toggleMic = () => {
    if (listening) {
      stopListening()
      return
    }
    if (!canListen) {
      setError(
        'Voice input is not supported in this browser. Type your message instead — voice replies still work in Chrome.',
      )
      return
    }
    stopSpeaking()
    unlockVoiceAudio()
    setError(null)
    const stop = startListening({
      onInterim: (text) => setValue(text),
      onFinal: (text) => {
        stopListeningRef.current = null
        setListening(false)
        void sendText(text)
      },
      onEnd: () => setListening(false),
      onError: (message) => {
        setListening(false)
        setError(message)
      },
    })
    if (!stop) {
      setError(
        'Voice input could not start in this browser. Type your message instead.',
      )
      return
    }
    stopListeningRef.current = stop
    setListening(true)
  }

  return (
    <div
      className="fixed inset-0 z-50 h-dvh bg-obsidian/70 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          stopSpeaking()
          onClose()
        }
      }}
    >
      <BackgroundFX />
      <aside className="absolute inset-y-0 right-0 flex w-full max-w-[410px] animate-rise flex-col border-l border-edge bg-navy shadow-2xl shadow-black/60">
        <header className="flex items-center gap-2.5 border-b border-edge/70 px-4 py-3">
          <span className="grid size-8 place-items-center rounded-lg bg-cobalt/15 ring-1 ring-cobalt/40">
            <Bot className="size-4 text-ice" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-[13px] font-semibold text-ink">AI chat</h2>
            <p className="text-[9px] uppercase tracking-[0.16em] text-faint">
              {thinking
                ? 'Thinking…'
                : listening
                  ? 'Listening… speak now'
                  : `Gemini · can create, move & delete${canSpeak && voiceOn ? ' · talks back' : ''}`}
            </p>
          </div>
          <button
            type="button"
            onClick={toggleVoice}
            aria-label={voiceOn ? 'Mute voice replies' : 'Unmute voice replies'}
            title={voiceOn ? 'Voice replies on — tap to mute' : 'Voice replies off — tap to unmute'}
            disabled={!canSpeak}
            className={cn(
              'grid size-7 place-items-center rounded-md transition-colors hover:bg-navy-elevated hover:text-ink disabled:opacity-30',
              voiceOn ? 'text-ice' : 'text-faint',
            )}
          >
            {voiceOn ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
          </button>
          <button
            type="button"
            onClick={() => {
              undo()
            }}
            aria-label="Undo last change"
            title="Undo last change"
            disabled={!showUndo}
            className="grid size-7 place-items-center rounded-md text-faint transition-colors hover:bg-navy-elevated hover:text-ink disabled:opacity-30"
          >
            <Undo2 className="size-4" />
          </button>
          <button
            type="button"
            onClick={clearChat}
            aria-label="Clear chat"
            title="Clear chat"
            disabled={chat.length === 0}
            className="grid size-7 place-items-center rounded-md text-faint transition-colors hover:bg-navy-elevated hover:text-ink disabled:opacity-30"
          >
            <Trash2 className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              stopSpeaking()
              stopListening()
              onClose()
            }}
            aria-label="Close chat"
            className="grid size-7 place-items-center rounded-md text-faint transition-colors hover:bg-navy-elevated hover:text-ink"
          >
            <X className="size-4" />
          </button>
        </header>

        <div className="border-b border-edge/60 bg-cobalt/[0.06] px-4 py-2">
          <p className="text-[10px] leading-relaxed text-muted">
            Talk or type — I can create, move, delete and complete tasks,
            blocks, meals and gym for you, manage your LeadPilot leads and
            callbacks, and I’ll tell you out loud what I
            did.{' '}
            {showUndo ? (
              <button
                type="button"
                onClick={() => undo()}
                className="font-medium text-ice underline underline-offset-2"
              >
                Undo last change
              </button>
            ) : null}
          </p>
        </div>

        <div className="scroll-thin min-h-0 flex-1 space-y-2.5 overflow-y-auto px-3 py-3">
          {chat.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center px-6 text-center">
              <span className="grid size-12 place-items-center rounded-2xl border border-edge bg-navy-elevated text-faint">
                <Bot className="size-5" />
              </span>
              <p className="mt-3 text-[12px] text-muted">Nothing here yet.</p>
              <p className="mt-1 text-[10px] leading-relaxed text-faint">
                Tap the mic and talk, or tap a suggestion — these are based
                on your real calendar and tasks. Everything I change shows
                up there right away.
              </p>
              <div className="mt-4 flex w-full flex-col gap-2">
                {suggestions.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    disabled={thinking}
                    onClick={() => {
                      unlockVoiceAudio()
                      void sendText(suggestion)
                    }}
                    className="rounded-xl border border-edge bg-navy-elevated px-3 py-2 text-left text-[11px] leading-relaxed text-muted transition-colors hover:border-ice/40 hover:text-ink disabled:opacity-40"
                  >
                    “{suggestion}”
                  </button>
                ))}
              </div>
            </div>
          ) : (
            chat.map((message) => (
              <div
                key={message.id}
                className={cn(
                  'flex flex-col',
                  message.role === 'user' ? 'items-end' : 'items-start',
                )}
              >
                <div
                  className={cn(
                    'max-w-[86%] whitespace-pre-line rounded-2xl px-3 py-2 text-[12px] leading-relaxed',
                    message.role === 'user'
                      ? 'rounded-br-md bg-cobalt/25 text-ink ring-1 ring-cobalt/30'
                      : 'rounded-bl-md border border-edge bg-navy-elevated text-ink/90',
                  )}
                >
                  {message.text}
                </div>
                <span className="mt-0.5 px-1 font-mono text-[8.5px] text-faint">
                  {message.role === 'user' ? 'you' : message.role} ·{' '}
                  {format(new Date(message.createdAt), 'HH:mm')}
                </span>
              </div>
            ))
          )}
          {thinking ? (
            <div className="flex flex-col items-start">
              <div className="flex items-center gap-2 rounded-2xl rounded-bl-md border border-edge bg-navy-elevated px-3 py-2 text-[12px] text-muted">
                <Bot className="size-3.5 animate-pulse text-ice" />
                Thinking…
              </div>
            </div>
          ) : null}
          <div ref={endRef} />
        </div>

        {error ? (
          <div className="border-t border-edge/60 bg-[#ef4444]/[0.07] px-4 py-2">
            <p className="text-[10px] leading-relaxed text-[#fca5a5]">{error}</p>
          </div>
        ) : null}

        <form
          onSubmit={submit}
          className="border-t border-edge/70 px-3 py-2.5"
          style={{ paddingBottom: 'max(0.625rem, env(safe-area-inset-bottom))' }}
        >
          <div className="flex items-end gap-2">
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={toggleMic}
              aria-label={listening ? 'Stop listening' : 'Talk to Meraki (voice input)'}
              title={
                canListen
                  ? listening
                    ? 'Tap to stop'
                    : 'Talk to Meraki'
                  : 'Voice input is not supported in this browser — type instead'
              }
              disabled={thinking}
              className={cn(
                'grid size-10 shrink-0 place-items-center rounded-xl transition-colors disabled:opacity-40',
                listening
                  ? 'animate-pulse bg-red-500/90 text-white'
                  : 'border border-edge bg-navy-elevated text-ice hover:border-ice/50',
              )}
            >
              {listening ? <Square className="size-4" /> : <Mic className="size-4" />}
            </button>
            <input
              value={value}
              onChange={(event) => setValue(event.target.value)}
              placeholder={listening ? 'Listening… speak now' : 'Type or tap the mic…'}
              disabled={thinking}
              className="min-w-0 flex-1 rounded-xl border border-edge bg-navy-elevated px-3 py-2.5 text-[12.5px] text-ink placeholder:text-faint focus:border-ice/50 focus:outline-none focus:ring-2 focus:ring-ice/10 disabled:opacity-50"
            />
            <button
              type="submit"
              aria-label="Send message"
              disabled={!value.trim() || thinking}
              className="grid size-10 shrink-0 place-items-center rounded-xl bg-cobalt text-[#0d0303] shadow-[0_0_18px_rgba(255,0,85,0.25)] transition-colors hover:bg-[#ff4d85] disabled:opacity-40"
            >
              <Send className="size-4" />
            </button>
          </div>
          <p className="mt-1.5 text-center text-[9px] text-faint">
            {voiceOn && canSpeak
              ? 'Gemini · replies out loud · changes sync like manual taps'
              : 'Gemini · changes sync like manual taps'}
          </p>
        </form>
      </aside>
    </div>
  )
}

import { Bot, Send, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { format } from 'date-fns'
import { cn } from '../lib/utils'
import { useStore } from '../store/store'

export function ChatPanel({ onClose }: { onClose: () => void }) {
  const chat = useStore((state) => state.chat)
  const addChatMessage = useStore((state) => state.addChatMessage)
  const clearChat = useStore((state) => state.clearChat)
  const [value, setValue] = useState('')
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [chat.length])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!value.trim()) return
    addChatMessage(value)
    setValue('')
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-obsidian/70 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <aside className="absolute inset-y-0 right-0 flex w-full max-w-[410px] animate-rise flex-col border-l border-edge bg-navy shadow-2xl shadow-black/60">
        <header className="flex items-center gap-2.5 border-b border-edge/70 px-4 py-3">
          <span className="grid size-8 place-items-center rounded-lg bg-cobalt/15 ring-1 ring-cobalt/40">
            <Bot className="size-4 text-ice" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-[13px] font-semibold text-ink">AI chat</h2>
            <p className="text-[9px] uppercase tracking-[0.16em] text-faint">
              Shell · no model connected
            </p>
          </div>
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
            onClick={onClose}
            aria-label="Close chat"
            className="grid size-7 place-items-center rounded-md text-faint transition-colors hover:bg-navy-elevated hover:text-ink"
          >
            <X className="size-4" />
          </button>
        </header>

        <div className="border-b border-edge/60 bg-[#f59e0b]/[0.06] px-4 py-2">
          <p className="text-[10px] leading-relaxed text-muted">
            <span className="font-medium text-[#fbbf24]">No AI yet.</span> Your
            messages are saved to your account, but nothing replies until a
            model and API key are wired. This is an empty shell on purpose — no
            fake assistant messages.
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
                Eventually you'll ask things like “move my 4pm and build a
                45-minute deep work block”. For now, messages are stored so the
                thread survives reloads.
              </p>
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
                    'max-w-[86%] rounded-2xl px-3 py-2 text-[12px] leading-relaxed',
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
          <div ref={endRef} />
        </div>

        <form
          onSubmit={submit}
          className="border-t border-edge/70 px-3 py-2.5"
          style={{ paddingBottom: 'max(0.625rem, env(safe-area-inset-bottom))' }}
        >
          <div className="flex items-end gap-2">
            <input
              value={value}
              onChange={(event) => setValue(event.target.value)}
              placeholder="Type a message…"
              className="min-w-0 flex-1 rounded-xl border border-edge bg-navy-elevated px-3 py-2.5 text-[12.5px] text-ink placeholder:text-faint focus:border-ice/50 focus:outline-none focus:ring-2 focus:ring-ice/10"
            />
            <button
              type="submit"
              aria-label="Send message"
              disabled={!value.trim()}
              className="grid size-10 shrink-0 place-items-center rounded-xl bg-cobalt text-white shadow-[0_0_18px_rgba(37,99,235,0.25)] transition-colors hover:bg-[#2f6ff0] disabled:opacity-40"
            >
              <Send className="size-4" />
            </button>
          </div>
          <p className="mt-1.5 text-center text-[9px] text-faint">
            Stored in your account · no model wired
          </p>
        </form>
      </aside>
    </div>
  )
}

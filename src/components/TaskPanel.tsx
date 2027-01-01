import { addDays, format, parseISO } from 'date-fns'
import {
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  GripVertical,
  ListTodo,
  Plus,
  Trash2,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { CATEGORY_META, PRIORITY_META } from '../lib/theme'
import { dateKey, formatRange } from '../lib/time'
import type { Block, Todo } from '../lib/types'
import { cn } from '../lib/utils'
import { useStore } from '../store/store'
import { EmptyHint, IconButton, Panel, PanelHeader } from './ui'

function TodoRow({ todo }: { todo: Todo }) {
  const toggleTodo = useStore((state) => state.toggleTodo)
  const removeTodo = useStore((state) => state.removeTodo)
  const autoScheduleTodo = useStore((state) => state.autoScheduleTodo)
  const done = Boolean(todo.doneAt)
  const priority = PRIORITY_META[todo.priority]

  return (
    <div
      draggable={!done}
      onDragStart={(event) => {
        event.dataTransfer.setData('text/plain', `todo:${todo.id}`)
        event.dataTransfer.effectAllowed = 'move'
      }}
      className={cn(
        'group flex items-start gap-2 rounded-lg border border-transparent px-2 py-2 transition-colors',
        !done && 'hover:border-edge hover:bg-navy-elevated/60',
        !done && 'cursor-grab active:cursor-grabbing',
      )}
    >
      <GripVertical className="mt-0.5 size-3.5 shrink-0 text-edge/90 transition-colors group-hover:text-faint" />

      <button
        type="button"
        onClick={() => toggleTodo(todo.id)}
        aria-label={done ? 'Mark as not done' : 'Mark as done'}
        className={cn(
          'mt-0.5 grid size-4 shrink-0 place-items-center rounded-[5px] border transition-colors',
          done
            ? 'border-ice/70 bg-ice/20 text-ice'
            : 'border-edge text-transparent hover:border-ice/60 hover:text-ice/40',
        )}
      >
        <Check className="size-3" strokeWidth={3} />
      </button>

      <div className="min-w-0 flex-1">
        <p
          className={cn(
            'text-[12.5px] leading-snug',
            done ? 'text-faint line-through' : 'text-ink/95',
          )}
        >
          {todo.title}
        </p>
        <div className="mt-0.5 flex items-center gap-1.5 text-[9.5px] text-faint">
          <span className={cn('size-1.5 rounded-full', priority.dot)} />
          <span className={priority.text}>{priority.label}</span>
          <span className="text-edge">·</span>
          <span>{todo.estimateMin}m</span>
          {todo.blockId ? (
            <>
              <span className="text-edge">·</span>
              <span className="text-ice/80">scheduled</span>
            </>
          ) : null}
          {todo.dueDate ? (
            <>
              <span className="text-edge">·</span>
              <span>due {format(parseISO(todo.dueDate), 'd MMM')}</span>
            </>
          ) : null}
          {todo.source === 'leadpilot' ? (
            <>
              <span className="text-edge">·</span>
              <span className="rounded-full bg-[#ff0055]/15 px-1.5 py-px font-medium text-[#ff8fb5]">
                from LeadPilot
              </span>
            </>
          ) : null}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-0.5 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
        <IconButton
          onClick={() => autoScheduleTodo(todo.id)}
          title="Schedule on the next free slot"
          aria-label="Schedule todo"
        >
          <CalendarPlus className="size-3.5" />
        </IconButton>
        <IconButton
          onClick={() => removeTodo(todo.id)}
          title="Delete task"
          aria-label="Delete task"
          className="hover:text-[#fda4af]"
        >
          <Trash2 className="size-3.5" />
        </IconButton>
      </div>
    </div>
  )
}

function BlockPreviewRow({
  block,
  onEdit,
}: {
  block: Block
  onEdit?: (block: Block) => void
}) {
  const meta = CATEGORY_META[block.category]
  const done = block.status === 'done'
  return (
    <button
      type="button"
      onClick={() => onEdit?.(block)}
      className="group flex w-full items-center gap-2 rounded-lg border border-transparent px-2 py-2 text-left transition-colors hover:border-edge hover:bg-navy-elevated/60"
    >
      <span className={cn('size-2 shrink-0 rounded-full', meta.dot)} />
      <span className="min-w-0 flex-1">
        <span
          className={cn(
            'block truncate text-[12.5px] leading-snug',
            done ? 'text-faint line-through' : 'text-ink/95',
          )}
        >
          {block.title}
        </span>
        <span className="mt-0.5 block font-mono text-[9.5px] text-faint">
          {formatRange(block.start, block.end)} · {meta.label}
        </span>
      </span>
      <span className="shrink-0 text-[9.5px] text-faint opacity-0 transition-opacity group-hover:opacity-100">
        Edit
      </span>
    </button>
  )
}

export function TaskPanel({
  previewDate,
  onPreviewDateChange,
  onEditBlock,
  onCreateOnDate,
}: {
  previewDate?: string | null
  onPreviewDateChange?: (date: string | null) => void
  onEditBlock?: (block: Block) => void
  onCreateOnDate?: (date: string) => void
}) {
  const todos = useStore((state) => state.todos)
  const blocks = useStore((state) => state.blocks)
  const addTodo = useStore((state) => state.addTodo)
  const [value, setValue] = useState('')

  const openCount = todos.filter((todo) => !todo.doneAt).length

  const sorted = useMemo(
    () =>
      [...todos].sort((a, b) => {
        const doneDelta = Number(Boolean(a.doneAt)) - Number(Boolean(b.doneAt))
        if (doneDelta !== 0) return doneDelta
        if (a.priority !== b.priority) return a.priority - b.priority
        return a.createdAt.localeCompare(b.createdAt)
      }),
    [todos],
  )

  // Date preview: exact-day tasks + blocks only (read-only filter over the
  // same data — nothing is created, moved or deleted by previewing).
  const previewTodos = useMemo(() => {
    if (!previewDate) return []
    const byId = new Map(blocks.map((block) => [block.id, block]))
    return todos
      .filter((todo) => {
        if (!todo.blockId) return false
        return byId.get(todo.blockId)?.date === previewDate
      })
      .sort((a, b) => Number(Boolean(a.doneAt)) - Number(Boolean(b.doneAt)))
  }, [blocks, todos, previewDate])

  const previewBlocks = useMemo(() => {
    if (!previewDate) return []
    const linkedIds = new Set(
      previewTodos.map((todo) => todo.blockId).filter(Boolean),
    )
    const linkedTodoIds = new Set(previewTodos.map((todo) => todo.id))
    return blocks
      .filter(
        (block) =>
          block.date === previewDate &&
          block.status !== 'skipped' &&
          !linkedIds.has(block.id) &&
          !(block.todoId && linkedTodoIds.has(block.todoId)),
      )
      .sort((a, b) => a.start.localeCompare(b.start))
  }, [blocks, previewDate, previewTodos])

  const shiftPreviewDay = (delta: number) => {
    const base = previewDate ? parseISO(previewDate) : new Date()
    onPreviewDateChange?.(dateKey(addDays(base, delta)))
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!value.trim()) return
    addTodo(value)
    setValue('')
  }

  return (
    <Panel className="shrink-0">
      <PanelHeader
        title="Tasks"
        icon={<ListTodo className="size-3.5" />}
        right={
          <span className="rounded-md border border-edge bg-navy-elevated px-1.5 py-0.5 font-mono text-[10px] text-faint">
            {openCount} open
          </span>
        }
      />

      <form onSubmit={submit} className="flex gap-2 px-3 pt-3">
        <input
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder="Add a task…"
          className="min-w-0 flex-1 rounded-lg border border-edge bg-navy-elevated px-2.5 py-2 text-[12.5px] text-ink placeholder:text-faint focus:border-ice/50 focus:outline-none focus:ring-2 focus:ring-ice/10"
        />
        <button
          type="submit"
          aria-label="Add task"
          className="grid size-9 shrink-0 place-items-center rounded-lg bg-cobalt text-[#0d0303] shadow-[0_0_18px_rgba(255,0,85,0.25)] transition-colors hover:bg-[#ff4d85]"
        >
          <Plus className="size-4" strokeWidth={2.4} />
        </button>
      </form>
      <p className="px-3 pt-1.5 text-[9.5px] text-faint">
        Enter to add · drag onto the calendar to lock in a time
      </p>

      <div className="mx-3 mt-2.5 flex items-center gap-1 rounded-lg border border-edge bg-navy-elevated/50 p-1.5">
        <IconButton
          onClick={() => shiftPreviewDay(-1)}
          aria-label="Preview previous day"
          title="Previous day"
        >
          <ChevronLeft className="size-3.5" />
        </IconButton>
        <input
          type="date"
          value={previewDate ?? ''}
          onChange={(event) =>
            onPreviewDateChange?.(event.target.value || null)
          }
          aria-label="Preview date"
          className="min-w-0 flex-1 rounded-md border border-edge bg-navy px-2 py-1.5 text-[11.5px] text-ink focus:border-ice/50 focus:outline-none"
        />
        <IconButton
          onClick={() => shiftPreviewDay(1)}
          aria-label="Preview next day"
          title="Next day"
        >
          <ChevronRight className="size-3.5" />
        </IconButton>
        <button
          type="button"
          onClick={() => onPreviewDateChange?.(null)}
          aria-pressed={!previewDate}
          className={cn(
            'shrink-0 rounded-md px-2 py-1.5 text-[10.5px] font-medium transition-colors',
            previewDate
              ? 'text-faint hover:text-ink'
              : 'bg-cobalt/20 text-ice shadow-[inset_0_0_0_1px_rgba(187,239,31,0.25)]',
          )}
        >
          All
        </button>
      </div>
      <p className="px-3 pt-1.5 text-[9.5px] text-faint">
        {previewDate
          ? `Showing only ${format(parseISO(previewDate), 'EEEE d MMM')} — tap any item to edit it.`
          : 'Showing all tasks. Pick a date above to preview one exact day.'}
      </p>

      <div className="max-h-[320px] overflow-y-auto scroll-thin px-1.5 py-1.5 lg:max-h-none">
        {previewDate ? (
          previewTodos.length === 0 && previewBlocks.length === 0 ? (
            <div>
              <EmptyHint>
                Nothing scheduled on{' '}
                {format(parseISO(previewDate), 'EEEE d MMM')} yet.
              </EmptyHint>
              {onCreateOnDate ? (
                <div className="px-3 pb-2 text-center">
                  <button
                    type="button"
                    onClick={() => onCreateOnDate(previewDate)}
                    className="rounded-lg bg-cobalt px-3 py-1.5 text-[11px] font-medium text-white transition-colors hover:bg-[#ff4d85]"
                  >
                    + Add block this day
                  </button>
                </div>
              ) : null}
            </div>
          ) : (
            <>
              {previewTodos.length > 0 ? (
                <>
                  <p className="px-2 pb-1 pt-1 text-[9px] font-semibold uppercase tracking-[0.18em] text-faint">
                    Tasks that day
                  </p>
                  {previewTodos.map((todo) => (
                    <TodoRow key={todo.id} todo={todo} />
                  ))}
                </>
              ) : null}
              {previewBlocks.length > 0 ? (
                <>
                  <p className="px-2 pb-1 pt-2 text-[9px] font-semibold uppercase tracking-[0.18em] text-faint">
                    Blocks that day
                  </p>
                  {previewBlocks.map((block) => (
                    <BlockPreviewRow
                      key={block.id}
                      block={block}
                      onEdit={onEditBlock}
                    />
                  ))}
                </>
              ) : null}
            </>
          )
        ) : sorted.length === 0 ? (
          <EmptyHint>No tasks yet. Capture the first thing on your mind.</EmptyHint>
        ) : (
          sorted.map((todo) => <TodoRow key={todo.id} todo={todo} />)
        )}
      </div>
    </Panel>
  )
}

import {
  CalendarPlus,
  Check,
  GripVertical,
  ListTodo,
  Plus,
  Trash2,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { PRIORITY_META } from '../lib/theme'
import type { Todo } from '../lib/types'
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

export function TaskPanel() {
  const todos = useStore((state) => state.todos)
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
          className="grid size-9 shrink-0 place-items-center rounded-lg bg-cobalt text-white shadow-[0_0_18px_rgba(37,99,235,0.25)] transition-colors hover:bg-[#2f6ff0]"
        >
          <Plus className="size-4" strokeWidth={2.4} />
        </button>
      </form>
      <p className="px-3 pt-1.5 text-[9.5px] text-faint">
        Enter to add · drag onto the calendar to lock in a time
      </p>

      <div className="max-h-[320px] overflow-y-auto scroll-thin px-1.5 py-1.5 lg:max-h-none">
        {sorted.length === 0 ? (
          <EmptyHint>No tasks yet. Capture the first thing on your mind.</EmptyHint>
        ) : (
          sorted.map((todo) => <TodoRow key={todo.id} todo={todo} />)
        )}
      </div>
    </Panel>
  )
}

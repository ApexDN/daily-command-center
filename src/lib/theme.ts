import type { Category } from './types'

interface CategoryMeta {
  label: string
  dot: string
  block: string
  text: string
  chip: string
}

export const CATEGORY_META: Record<Category, CategoryMeta> = {
  project: {
    label: 'Project',
    dot: 'bg-[#3b82f6]',
    block:
      'border-[#3b82f6]/30 bg-[#1d4ed8]/25 text-[#d8e6ff] hover:bg-[#1d4ed8]/35',
    text: 'text-[#93c5fd]',
    chip: 'border-[#3b82f6]/40 bg-[#1d4ed8]/20 text-[#bfdbfe]',
  },
  gym: {
    label: 'Gym',
    dot: 'bg-[#38bdf8]',
    block:
      'border-[#38bdf8]/30 bg-[#0284c7]/25 text-[#d7f0ff] hover:bg-[#0284c7]/35',
    text: 'text-[#7dd3fc]',
    chip: 'border-[#38bdf8]/40 bg-[#0284c7]/20 text-[#bae6fd]',
  },
  meal: {
    label: 'Meal',
    dot: 'bg-[#2dd4bf]',
    block:
      'border-[#2dd4bf]/25 bg-[#0f766e]/25 text-[#ccfbf1] hover:bg-[#0f766e]/35',
    text: 'text-[#5eead4]',
    chip: 'border-[#2dd4bf]/35 bg-[#0f766e]/20 text-[#99f6e4]',
  },
  call: {
    label: 'Call',
    dot: 'bg-[#818cf8]',
    block:
      'border-[#818cf8]/30 bg-[#4338ca]/25 text-[#e0e7ff] hover:bg-[#4338ca]/35',
    text: 'text-[#a5b4fc]',
    chip: 'border-[#818cf8]/40 bg-[#4338ca]/20 text-[#c7d2fe]',
  },
  personal: {
    label: 'Personal',
    dot: 'bg-[#a78bfa]',
    block:
      'border-[#a78bfa]/30 bg-[#7c3aed]/20 text-[#ede9fe] hover:bg-[#7c3aed]/30',
    text: 'text-[#c4b5fd]',
    chip: 'border-[#a78bfa]/40 bg-[#7c3aed]/20 text-[#ddd6fe]',
  },
}

export const PRIORITY_META = {
  1: { label: 'High', dot: 'bg-[#fb7185]', text: 'text-[#fda4af]' },
  2: { label: 'Medium', dot: 'bg-[#38bdf8]', text: 'text-[#7dd3fc]' },
  3: { label: 'Low', dot: 'bg-[#64748b]', text: 'text-[#94a3b8]' },
} as const

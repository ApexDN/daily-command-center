import type { Category } from './types'

interface CategoryMeta {
  label: string
  dot: string
  block: string
  text: string
  chip: string
}

/**
 * Neon Luxe categories, derived from the palette
 * (#0D0303 base · #FF0055 pink · #BBEF1F lime · #EFF8FF ice)
 * plus tints of pink/lime/ice so all five stay distinguishable.
 */
export const CATEGORY_META: Record<Category, CategoryMeta> = {
  project: {
    label: 'Project',
    dot: 'bg-[#ff0055]',
    block:
      'border-[#ff0055]/40 bg-[#ff0055]/20 text-[#ffd6e4] hover:bg-[#ff0055]/30',
    text: 'text-[#ff8fb5]',
    chip: 'border-[#ff0055]/40 bg-[#ff0055]/15 text-[#ffc2d8]',
  },
  gym: {
    label: 'Gym',
    dot: 'bg-[#bbef1f]',
    block:
      'border-[#bbef1f]/35 bg-[#bbef1f]/20 text-[#f0ffc4] hover:bg-[#bbef1f]/30',
    text: 'text-[#d4f75a]',
    chip: 'border-[#bbef1f]/40 bg-[#bbef1f]/15 text-[#ecffb8]',
  },
  meal: {
    label: 'Meal',
    dot: 'bg-[#3ef2b6]',
    block:
      'border-[#3ef2b6]/35 bg-[#3ef2b6]/20 text-[#d9fff2] hover:bg-[#3ef2b6]/30',
    text: 'text-[#6ff7cd]',
    chip: 'border-[#3ef2b6]/40 bg-[#3ef2b6]/15 text-[#c8ffe9]',
  },
  call: {
    label: 'Call',
    dot: 'bg-[#ff4d85]',
    block:
      'border-[#ff4d85]/40 bg-[#ff4d85]/20 text-[#ffd9e7] hover:bg-[#ff4d85]/30',
    text: 'text-[#ff7aa8]',
    chip: 'border-[#ff4d85]/40 bg-[#ff4d85]/15 text-[#ffc7da]',
  },
  personal: {
    label: 'Personal',
    dot: 'bg-[#bfe3ff]',
    block:
      'border-[#bfe3ff]/35 bg-[#bfe3ff]/15 text-[#eff8ff] hover:bg-[#bfe3ff]/25',
    text: 'text-[#bfe3ff]',
    chip: 'border-[#bfe3ff]/40 bg-[#bfe3ff]/15 text-[#dff1ff]',
  },
}

export const PRIORITY_META = {
  1: { label: 'High', dot: 'bg-[#ff0055]', text: 'text-[#ff8fb5]' },
  2: { label: 'Medium', dot: 'bg-[#bbef1f]', text: 'text-[#d4f75a]' },
  3: { label: 'Low', dot: 'bg-[#74879c]', text: 'text-[#a9b7c9]' },
} as const

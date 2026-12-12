import {
  addDays,
  eachDayOfInterval,
  endOfWeek,
  format,
  getDay,
  parseISO,
  startOfDay,
  startOfWeek,
} from 'date-fns'

export const DAY_START_HOUR = 6
export const DAY_END_HOUR = 24
export const ROW_HEIGHT = 64
export const PX_PER_MIN = ROW_HEIGHT / 60
export const GRID_HEIGHT = (DAY_END_HOUR - DAY_START_HOUR) * ROW_HEIGHT
export const SNAP_MIN = 15

export const dateKey = (input: Date | string): string =>
  format(typeof input === 'string' ? parseISO(input) : input, 'yyyy-MM-dd')

export const todayKey = (): string => dateKey(new Date())

export const todayWeekday = (): number => new Date().getDay()

/** Build an ISO timestamp from a day and minutes-from-midnight (local time). */
export function isoAt(day: Date | string, minutes: number): string {
  const base = typeof day === 'string' ? parseISO(day) : day
  const d = new Date(base)
  d.setHours(0, 0, 0, 0)
  d.setMinutes(minutes)
  return d.toISOString()
}

export function fromDateAndTime(date: string, time: string): string {
  return new Date(`${date}T${time}:00`).toISOString()
}

export function minutesOf(iso: string): number {
  const d = new Date(iso)
  return d.getHours() * 60 + d.getMinutes()
}

export function topForMinutes(minutes: number): number {
  return (minutes - DAY_START_HOUR * 60) * PX_PER_MIN
}

export function heightForMinutes(minutes: number): number {
  return Math.max(24, minutes * PX_PER_MIN - 2)
}

export function timeInputValue(iso: string): string {
  return format(new Date(iso), 'HH:mm')
}

export function dateInputValue(iso: string): string {
  return format(new Date(iso), 'yyyy-MM-dd')
}

export function formatTime(iso: string): string {
  return format(new Date(iso), 'HH:mm')
}

export function formatRange(start: string, end: string): string {
  return `${formatTime(start)} – ${formatTime(end)}`
}

export function formatMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = Math.round(minutes % 60)
  if (h && m) return `${h}h ${m}m`
  if (h) return `${h}h`
  return `${m}m`
}

/** `42:17` under an hour, `1:12:05` above. */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${m}:${String(s).padStart(2, '0')}`
}

export function formatUntil(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / 60_000))
  return formatMinutes(minutes)
}

/** Round up to the next 30-minute mark, floored at 09:00. */
export function nextSlot(now: Date): string {
  const minutes = now.getHours() * 60 + now.getMinutes()
  const rounded = Math.ceil((minutes + 5) / 30) * 30
  return isoAt(now, Math.min(Math.max(rounded, 9 * 60), 23 * 60))
}

export function addMinutesIso(iso: string, minutes: number): string {
  return new Date(new Date(iso).getTime() + minutes * 60_000).toISOString()
}

export function weekOf(anchor: Date): Date[] {
  return eachDayOfInterval({
    start: startOfWeek(anchor, { weekStartsOn: 1 }),
    end: endOfWeek(anchor, { weekStartsOn: 1 }),
  })
}

export function shiftDay(day: Date, amount: number): Date {
  return addDays(day, amount)
}

export function weekdayOf(day: Date): number {
  return getDay(day)
}

export function startOfDayDate(day: Date): Date {
  return startOfDay(day)
}

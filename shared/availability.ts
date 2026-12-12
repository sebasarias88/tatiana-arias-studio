import { holidayName } from './holidays'
import { toMs, weekday } from './time'
import type { BookingSettings, WorkingRange } from './types'

/** A busy interval in epoch milliseconds (appointment incl. buffer, or time off). */
export interface Busy {
  start: number
  end: number
}

export interface DayContext {
  day: string
  hours: WorkingRange[]
  busy: Busy[]
  booking: BookingSettings
  /** Holiday overrides: day → works. */
  holidayOverrides: Record<string, boolean>
  nowMs: number
}

/** Working ranges that apply on a given day (empty on non-working holidays). */
export function rangesForDay(ctx: Pick<DayContext, 'day' | 'hours' | 'booking' | 'holidayOverrides'>): WorkingRange[] {
  const holiday = holidayName(ctx.day)
  if (holiday) {
    const override = ctx.holidayOverrides[ctx.day]
    const works = override ?? ctx.booking.workOnHolidays
    if (!works) return []
  }
  const wd = weekday(ctx.day)
  return ctx.hours.filter(h => h.weekday === wd).sort((a, b) => a.startMin - b.startMin)
}

/**
 * Start times (ISO UTC) where an appointment of `durationMin` fits:
 * the service must end inside a working range, and service + cleanup buffer
 * must not overlap any busy interval.
 */
export function freeSlots(ctx: DayContext, durationMin: number, opts: { ignoreNotice?: boolean } = {}): string[] {
  const { booking } = ctx
  const step = Math.max(5, booking.slotStepMin)
  const earliest = opts.ignoreNotice ? -Infinity : ctx.nowMs + booking.minNoticeHours * 3_600_000
  const out: string[] = []
  for (const range of rangesForDay(ctx)) {
    for (let m = range.startMin; m + durationMin <= range.endMin; m += step) {
      const start = toMs(ctx.day, m)
      if (start < earliest) continue
      const end = start + (durationMin + booking.bufferMin) * 60_000
      if (ctx.busy.some(b => b.start < end && b.end > start)) continue
      out.push(new Date(start).toISOString())
    }
  }
  return out
}

/** True when [start, end) overlaps a busy interval. Used to warn when forcing a time. */
export function overlaps(busy: Busy[], start: number, end: number): boolean {
  return busy.some(b => b.start < end && b.end > start)
}

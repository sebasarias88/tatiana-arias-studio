import { freeSlots, overlaps, type Busy } from '../shared/availability'
import { decideDeposit } from '../shared/deposits'
import { defaultSettings, settingKeys } from '../shared/settings'
import { addDays, localDay, toIso } from '../shared/time'
import type { Category, DepositRule, Service, Settings, WorkingRange } from '../shared/types'
import { fail, loadAppointments, now, toCategory, toRange, toService, token, uid } from './lib'

export async function loadSettings(db: D1Database): Promise<Settings> {
  const { results } = await db.prepare('SELECT key, value FROM settings').all<{ key: string; value: string }>()
  const out = structuredClone(defaultSettings) as Settings
  for (const r of results) {
    const key = r.key as keyof Settings
    if (!settingKeys.includes(key)) continue
    // Merge so new default fields appear even in settings saved before they existed.
    ;(out as unknown as Record<string, unknown>)[key] = { ...(out[key] as object), ...(JSON.parse(r.value) as object) }
  }
  return out
}

export async function saveSetting<K extends keyof Settings>(db: D1Database, key: K, value: Settings[K]) {
  await db
    .prepare('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at')
    .bind(key, JSON.stringify(value), now())
    .run()
}

export async function loadCatalog(db: D1Database): Promise<{ categories: Category[]; services: Service[] }> {
  const [c, s] = await Promise.all([
    db.prepare('SELECT * FROM service_categories ORDER BY sort, name').all<Record<string, unknown>>(),
    db.prepare('SELECT * FROM services ORDER BY sort, name').all<Record<string, unknown>>(),
  ])
  return { categories: c.results.map(toCategory), services: s.results.map(toService) }
}

export async function loadHours(db: D1Database): Promise<WorkingRange[]> {
  const { results } = await db.prepare('SELECT * FROM working_hours ORDER BY weekday, start_min').all<Record<string, unknown>>()
  return results.map(toRange)
}

export async function loadHolidayOverrides(db: D1Database): Promise<Record<string, boolean>> {
  const { results } = await db.prepare('SELECT day, works FROM holiday_overrides').all<{ day: string; works: number }>()
  return Object.fromEntries(results.map(r => [r.day, !!r.works]))
}

/** Busy intervals between two instants: active appointments (with buffer) and time off. */
export async function loadBusy(db: D1Database, fromIso: string, toIsoStr: string, excludeAppointmentId?: string, ignoreAppointments = false): Promise<Busy[]> {
  const [appts, off] = await Promise.all([
    ignoreAppointments
      ? Promise.resolve({ results: [] as { id: string; starts_at: string; ends_at: string }[] })
      : db
      .prepare("SELECT id, starts_at, ends_at FROM appointments WHERE status IN ('pending','confirmed','arrived') AND starts_at < ? AND ends_at > ?")
      .bind(toIsoStr, fromIso)
      .all<{ id: string; starts_at: string; ends_at: string }>(),
    db.prepare('SELECT starts_at, ends_at FROM time_off WHERE starts_at < ? AND ends_at > ?').bind(toIsoStr, fromIso).all<{ starts_at: string; ends_at: string }>(),
  ])
  const toBusy = (r: { starts_at: string; ends_at: string }) => ({ start: new Date(r.starts_at).getTime(), end: new Date(r.ends_at).getTime() })
  return [...appts.results.filter(r => r.id !== excludeAppointmentId).map(toBusy), ...off.results.map(toBusy)]
}

export interface ScheduleContext {
  settings: Settings
  hours: WorkingRange[]
  holidayOverrides: Record<string, boolean>
}

export async function loadScheduleContext(db: D1Database): Promise<ScheduleContext> {
  const [settings, hours, holidayOverrides] = await Promise.all([loadSettings(db), loadHours(db), loadHolidayOverrides(db)])
  return { settings, hours, holidayOverrides }
}

/** Free start times per day for a duration, for a list of consecutive days. */
export async function slotsForDays(db: D1Database, ctx: ScheduleContext, days: string[], durationMin: number, opts: { ignoreNotice?: boolean; excludeAppointmentId?: string; ignoreAppointments?: boolean } = {}) {
  if (!days.length) return {}
  // ignoreAppointments: which days she works at all (open hours minus time off), to tell "full" from "closed".
  const busy = await loadBusy(db, toIso(days[0], 0), toIso(addDays(days[days.length - 1], 1), 0), opts.excludeAppointmentId, opts.ignoreAppointments)
  const nowMs = Date.now()
  const out: Record<string, string[]> = {}
  for (const day of days) {
    out[day] = freeSlots({ day, hours: ctx.hours, busy, booking: ctx.settings.booking, holidayOverrides: ctx.holidayOverrides, nowMs }, durationMin, { ignoreNotice: opts.ignoreNotice })
  }
  return out
}

/** Resolves service ids into ordered lines (main services first, then add-ons). */
export async function resolveServices(db: D1Database, ids: unknown, opts: { onlineOnly?: boolean } = {}): Promise<Service[]> {
  if (!Array.isArray(ids) || !ids.length || ids.length > 10 || !ids.every(i => typeof i === 'string')) fail(400, 'Elige al menos un servicio')
  const list = ids as string[]
  const { results } = await db
    .prepare(`SELECT * FROM services WHERE active = 1 AND id IN (${list.map(() => '?').join(',')})`)
    .bind(...list)
    .all<Record<string, unknown>>()
  const services = results.map(toService).filter(s => !opts.onlineOnly || s.bookableOnline)
  if (services.length !== new Set(list).size) fail(400, 'Algún servicio ya no está disponible')
  if (!services.some(s => s.kind === 'service')) fail(400, 'Elige al menos un servicio principal (los adicionales van con uno)')
  return services.sort((a, b) => (a.kind === b.kind ? list.indexOf(a.id) - list.indexOf(b.id) : a.kind === 'service' ? -1 : 1))
}

export const totalDuration = (services: Service[]) => services.reduce((s, x) => s + x.durationMin, 0)
export const totalPrice = (services: Service[]) => (services.some(s => s.price == null) ? null : services.reduce((s, x) => s + (x.price ?? 0), 0))

export interface NewAppointment {
  clientId: string
  clientRule: DepositRule
  services: Service[]
  startsAt: string
  source: 'admin' | 'online'
  status: 'pending' | 'confirmed'
  clientNote: string | null
  internalNote: string | null
  /** Admin can force a deposit decision; online always uses the rules. */
  deposit?: { required: boolean; amount: number | null }
  /** Admin may book over a conflict after being warned. */
  allowOverlap?: boolean
  ignoreHours?: boolean
}

/** Creates an appointment after re-checking availability on the server (never trusts the browser). */
export async function createAppointment(db: D1Database, ctx: ScheduleContext, input: NewAppointment) {
  const start = new Date(input.startsAt)
  if (Number.isNaN(start.getTime())) fail(400, 'Hora no válida')
  const duration = totalDuration(input.services)
  const { bufferMin } = ctx.settings.booking
  const endMs = start.getTime() + (duration + bufferMin) * 60_000
  const day = localDay(start)
  if (!input.ignoreHours) {
    const slots = (await slotsForDays(db, ctx, [day], duration, { ignoreNotice: input.source === 'admin' }))[day]
    if (!slots.includes(start.toISOString())) {
      if (input.source === 'online') fail(409, 'Ese horario acaba de ocuparse. Elige otra hora, por favor.')
      if (!input.allowOverlap) fail(409, 'Ese horario se cruza con otra cita, un bloqueo o está fuera de tu horario.')
    }
  } else if (!input.allowOverlap) {
    const busy = await loadBusy(db, start.toISOString(), new Date(endMs).toISOString())
    if (overlaps(busy, start.getTime(), endMs)) fail(409, 'Ese horario se cruza con otra cita o un bloqueo.')
  }

  const expectedTotal = totalPrice(input.services)
  let deposit = input.deposit
  if (!deposit) {
    const noShows = await db.prepare("SELECT COUNT(*) AS n FROM appointments WHERE client_id = ? AND status = 'no_show'").bind(input.clientId).first<{ n: number }>()
    const d = decideDeposit({ settings: ctx.settings.deposits, day, clientRule: input.clientRule, clientNoShows: noShows?.n ?? 0, serviceRules: input.services.map(s => s.depositRule), total: expectedTotal })
    deposit = { required: d.required, amount: d.amount }
  }

  const id = uid()
  const ts = now()
  const publicToken = token()
  const stmts = [
    db
      .prepare(
        `INSERT INTO appointments (id, client_id, starts_at, ends_at, status, source, expected_total, client_note, internal_note,
          deposit_required, deposit_amount, deposit_status, public_token, confirmed_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        id,
        input.clientId,
        start.toISOString(),
        new Date(endMs).toISOString(),
        input.status,
        input.source,
        expectedTotal,
        input.clientNote,
        input.internalNote,
        deposit.required ? 1 : 0,
        deposit.required ? deposit.amount : null,
        deposit.required ? 'pending' : 'none',
        publicToken,
        input.status === 'confirmed' ? ts : null,
        ts,
        ts,
      ),
    ...input.services.map((s, i) =>
      db.prepare('INSERT INTO appointment_services (appointment_id, service_id, name, kind, price, duration_min, sort) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id, s.id, s.name, s.kind, s.price, s.durationMin, i),
    ),
  ]
  await db.batch(stmts)
  if (!input.allowOverlap) {
    // Two clients can submit the same slot at the same instant. The check above ran before
    // either insert, so re-check now: the later one loses and is removed.
    const clash = await db
      .prepare("SELECT COUNT(*) AS n FROM appointments WHERE id != ? AND status IN ('pending','confirmed','arrived') AND starts_at < ? AND ends_at > ? AND created_at <= ?")
      .bind(id, new Date(endMs).toISOString(), start.toISOString(), ts)
      .first<{ n: number }>()
    if (clash && clash.n > 0) {
      await db.prepare('DELETE FROM appointments WHERE id = ?').bind(id).run()
      fail(409, 'Ese horario acaba de ocuparse. Elige otra hora, por favor.')
    }
  }
  const [appointment] = await loadAppointments(db, 'a.id = ?', [id])
  return appointment
}

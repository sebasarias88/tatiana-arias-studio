import { contactPhone, formatPhone, normalizePhone, searchKey } from '../shared/phone'
import { parseCoords } from '../shared/maps'
import { defaultSettings, settingKeys } from '../shared/settings'
import { addDays, daysBetween, isValidDay, localDay, toIso, todayLocal } from '../shared/time'
import type { AppointmentStatus, Bootstrap, CustomServiceInput, OtherIncomeCategory, Service, ClientDetail, ClientListItem, ExpenseCategory, MoneySummary, Owner, PaymentMethod, Settings, TodayData } from '../shared/types'
import { createAppointment, loadCatalog, loadHolidayOverrides, loadHours, loadScheduleContext, loadSettings, resolveServices, saveSetting, slotsForDays, totalDuration, totalPrice } from './data'
import type { Env } from './env'
import { json } from './http'
import { fail, int, loadAppointments, now, readBody, str, toClient, toTimeOff, uid } from './lib'
import { deleteMedia, storeUpload } from './media'
import { cleanup, storageSummary, visitsSummary } from './analytics'
import { loadWaitlist } from './waitlist'
import type { AppointmentPhoto, GalleryItem } from '../shared/types'

type Handler = (ctx: { request: Request; env: Env; owner: Owner; params: string[]; url: URL }) => Promise<Response>
const routes: [string, RegExp, Handler][] = []
const route = (method: string, pattern: string, handler: Handler) => routes.push([method, new RegExp(`^${pattern}$`), handler])

const METHODS: PaymentMethod[] = ['cash', 'nequi', 'daviplata', 'transfer', 'card', 'other']
const EXPENSE_CATEGORIES: ExpenseCategory[] = ['supplies', 'rent', 'utilities', 'transport', 'training', 'equipment', 'other']
const dayParam = (url: URL, key: string) => {
  const v = url.searchParams.get(key)
  if (!isValidDay(v)) fail(400, 'Fecha no válida')
  return v as string
}

// ---------------------------------------------------------------- bootstrap & settings

route('GET', 'bootstrap', async ({ env, owner }) => {
  const [settings, catalog, hours, holidayOverrides] = await Promise.all([loadSettings(env.DB), loadCatalog(env.DB), loadHours(env.DB), loadHolidayOverrides(env.DB)])
  const data: Bootstrap = { owner, settings, ...catalog, hours, holidayOverrides }
  return json(data)
})

route('PUT', 'settings/(\\w+)', async ({ request, env, params }) => {
  const key = params[0] as keyof Settings
  if (!settingKeys.includes(key)) fail(404, 'Ajuste desconocido')
  const body = await readBody<Record<string, unknown>>(request)
  // Keep only known fields with the same type as the defaults.
  const base = defaultSettings[key] as unknown as Record<string, unknown>
  const current = (await loadSettings(env.DB))[key] as unknown as Record<string, unknown>
  const next: Record<string, unknown> = { ...current }
  for (const [k, v] of Object.entries(body)) {
    if (!(k in base)) continue
    const expected = base[k]
    if (expected === null || v === null || typeof v === typeof expected || (Array.isArray(expected) && Array.isArray(v))) next[k] = v
  }
  if (key === 'business') {
    const phone = normalizePhone(String(next.whatsapp ?? ''))
    if (!phone) fail(400, 'El WhatsApp del negocio no es válido')
    next.whatsapp = phone
    next.address = str(next.address, 160)
    next.directions = str(next.directions, 300)
    // Only real Google Maps links (they are opened from the public page).
    const maps = str(next.mapsUrl, 500)
    next.mapsUrl = maps && /^https:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps|(www\.)?google\.[a-z.]+\/maps|maps\.google\.[a-z.]+)\//.test(maps) ? maps : null
    if (maps && !next.mapsUrl) fail(400, 'El link del mapa debe ser de Google Maps (Compartir → Copiar enlace)')
    const rawCoords = str(next.coords, 80)
    next.coords = parseCoords(rawCoords)
    if (rawCoords && !next.coords) fail(400, 'Las coordenadas no son válidas. Deben verse así: 4.5440001, -75.6914083')
  }
  if (key === 'payments') {
    const types = ['nequi', 'daviplata', 'bancolombia', 'llave', 'bank', 'other']
    const list = Array.isArray(next.accounts) ? (next.accounts as Record<string, unknown>[]).slice(0, 12) : []
    const accounts = list.map(a => {
      const number = str(a.number, 60)
      if (!number) fail(400, 'Cada cuenta necesita su número o llave')
      const qrKey = typeof a.qrKey === 'string' && /^u\/[0-9a-f-]{36}$/.test(a.qrKey) ? a.qrKey : null
      return { id: str(a.id, 60) ?? uid(), type: types.includes(a.type as string) ? a.type : 'other', label: str(a.label, 40), number, holder: str(a.holder, 60), qrKey }
    })
    // Remove QR images that are no longer used by any account.
    const before = ((current.accounts as { qrKey: string | null }[]) ?? []).map(a => a.qrKey).filter((k): k is string => !!k)
    const after = new Set(accounts.map(a => a.qrKey).filter(Boolean))
    for (const k of before) if (!after.has(k)) await deleteIfUnused(env, k)
    next.accounts = accounts
  }
  if (key === 'booking') {
    for (const k of ['slotStepMin', 'bufferMin', 'minNoticeHours', 'maxDaysAhead', 'clientCancelHours', 'maxPendingPerPhone', 'remindUnconfirmedHours'])
      if (typeof next[k] !== 'number' || (next[k] as number) < 0 || (next[k] as number) > 1000) fail(400, 'Revisa los números de las reglas de reserva')
    if ((next.slotStepMin as number) < 5) fail(400, 'El intervalo mínimo es de 5 minutos')
  }
  await saveSetting(env.DB, key, next as never)
  return json(next)
})

// ---------------------------------------------------------------- catalog

const serviceFields = (b: Record<string, unknown>) => {
  const out: Record<string, unknown> = {}
  if ('name' in b) out.name = str(b.name, 80) ?? fail(400, 'El servicio necesita un nombre')
  if ('description' in b) out.description = str(b.description, 400)
  if ('price' in b) out.price = b.price === null ? null : (int(b.price) ?? fail(400, 'Precio no válido'))
  if ('durationMin' in b) {
    const d = int(b.durationMin)
    if (!d || d < 5 || d > 600) fail(400, 'La duración debe estar entre 5 y 600 minutos')
    out.duration_min = d
  }
  if ('durationConfirmed' in b) out.duration_confirmed = b.durationConfirmed ? 1 : 0
  if ('retouchDays' in b) out.retouch_days = b.retouchDays === null ? null : int(b.retouchDays)
  if ('bookableOnline' in b) out.bookable_online = b.bookableOnline ? 1 : 0
  if ('active' in b) out.active = b.active ? 1 : 0
  if ('sort' in b) out.sort = int(b.sort) ?? 0
  if ('categoryId' in b) out.category_id = str(b.categoryId, 60) ?? fail(400, 'Categoría no válida')
  if ('kind' in b) out.kind = b.kind === 'addon' ? 'addon' : 'service'
  if ('depositRule' in b) out.deposit_rule = ['inherit', 'always', 'never'].includes(b.depositRule as string) ? b.depositRule : 'inherit'
  if (typeof out.price === 'number' && (out.price as number) < 0) fail(400, 'Precio no válido')
  return out
}

route('POST', 'services', async ({ request, env }) => {
  const b = await readBody<Record<string, unknown>>(request)
  const f = serviceFields({ durationMin: 60, kind: 'service', price: null, ...b })
  if (!f.name || !f.category_id) fail(400, 'Faltan el nombre o la categoría')
  const id = uid()
  const cols = { id, ...f, created_at: now(), updated_at: now() }
  const keys = Object.keys(cols)
  await env.DB.prepare(`INSERT INTO services (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`)
    .bind(...Object.values(cols))
    .run()
  return json({ id })
})

/**
 * Deletes a service for good. Past and upcoming appointments keep their copy of the name,
 * price and duration (appointment_services), and its photos stay in the gallery without a service.
 */
route('DELETE', 'services/([\\w-]+)', async ({ env, params }) => {
  const row = await env.DB.prepare('SELECT name FROM services WHERE id = ?').bind(params[0]).first<{ name: string }>()
  if (!row) fail(404, 'Servicio no encontrado')
  await env.DB.batch([
    env.DB.prepare('UPDATE appointment_services SET service_id = NULL WHERE service_id = ?').bind(params[0]),
    env.DB.prepare('UPDATE gallery SET service_id = NULL WHERE service_id = ?').bind(params[0]),
    env.DB.prepare('DELETE FROM services WHERE id = ?').bind(params[0]),
  ])
  return json({ ok: true })
})

route('PATCH', 'services/([\\w-]+)', async ({ request, env, params }) => {
  const f = serviceFields(await readBody<Record<string, unknown>>(request))
  if (!Object.keys(f).length) return json({ ok: true })
  f.updated_at = now()
  await env.DB.prepare(`UPDATE services SET ${Object.keys(f).map(k => `${k} = ?`).join(', ')} WHERE id = ?`)
    .bind(...Object.values(f), params[0])
    .run()
  return json({ ok: true })
})

route('POST', 'categories', async ({ request, env }) => {
  const b = await readBody<{ name: string; sort: number }>(request)
  const name = str(b.name, 60) ?? fail(400, 'La categoría necesita un nombre')
  const id = uid()
  await env.DB.prepare('INSERT INTO service_categories (id, name, sort) VALUES (?, ?, ?)').bind(id, name, int(b.sort) ?? 99).run()
  return json({ id })
})

route('PATCH', 'categories/([\\w-]+)', async ({ request, env, params }) => {
  const b = await readBody<{ name: string; sort: number; active: boolean }>(request)
  const row = await env.DB.prepare('SELECT * FROM service_categories WHERE id = ?').bind(params[0]).first<{ name: string; sort: number; active: number }>()
  if (!row) fail(404, 'Categoría no encontrada')
  await env.DB.prepare('UPDATE service_categories SET name = ?, sort = ?, active = ? WHERE id = ?')
    .bind(str(b.name, 60) ?? row!.name, int(b.sort) ?? row!.sort, b.active === undefined ? row!.active : b.active ? 1 : 0, params[0])
    .run()
  return json({ ok: true })
})

// ---------------------------------------------------------------- schedule

route('PUT', 'hours', async ({ request, env }) => {
  const b = await readBody<{ ranges: { weekday: number; startMin: number; endMin: number }[] }>(request)
  const ranges = Array.isArray(b.ranges) ? b.ranges : fail(400, 'Horario no válido')
  for (const r of ranges) {
    if (![r.weekday, r.startMin, r.endMin].every(n => Number.isInteger(n)) || r.weekday < 0 || r.weekday > 6 || r.startMin < 0 || r.endMin > 1440 || r.endMin <= r.startMin)
      fail(400, 'Revisa las horas: la hora de salida debe ser después de la de entrada')
  }
  for (let d = 0; d < 7; d++) {
    const day = ranges.filter(r => r.weekday === d).sort((a, b) => a.startMin - b.startMin)
    for (let i = 1; i < day.length; i++) if (day[i].startMin < day[i - 1].endMin) fail(400, 'Hay rangos de horario que se cruzan el mismo día')
  }
  await env.DB.batch([
    env.DB.prepare('DELETE FROM working_hours'),
    ...ranges.map(r => env.DB.prepare('INSERT INTO working_hours (id, weekday, start_min, end_min) VALUES (?, ?, ?, ?)').bind(uid(), r.weekday, r.startMin, r.endMin)),
  ])
  return json(await loadHours(env.DB))
})

route('PUT', 'holidays/(\\d{4}-\\d{2}-\\d{2})', async ({ request, env, params }) => {
  const b = await readBody<{ works: boolean | null }>(request)
  if (b.works === null || b.works === undefined) await env.DB.prepare('DELETE FROM holiday_overrides WHERE day = ?').bind(params[0]).run()
  else await env.DB.prepare('INSERT INTO holiday_overrides (day, works) VALUES (?, ?) ON CONFLICT (day) DO UPDATE SET works = excluded.works').bind(params[0], b.works ? 1 : 0).run()
  return json({ ok: true })
})

route('POST', 'time-off', async ({ request, env }) => {
  const b = await readBody<{ startsAt: string; endsAt: string; kind: string; note: string }>(request)
  const s = new Date(String(b.startsAt))
  const e = new Date(String(b.endsAt))
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e <= s) fail(400, 'Revisa las fechas del bloqueo')
  if (e.getTime() - s.getTime() > 120 * 864e5) fail(400, 'Un bloqueo puede durar máximo 120 días')
  const kind = ['block', 'lunch', 'day_off', 'vacation', 'personal'].includes(b.kind as string) ? b.kind : 'block'
  const id = uid()
  await env.DB.prepare('INSERT INTO time_off (id, starts_at, ends_at, kind, note, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(id, s.toISOString(), e.toISOString(), kind, str(b.note, 200), now())
    .run()
  return json({ id })
})

route('DELETE', 'time-off/([\\w-]+)', async ({ env, params }) => {
  await env.DB.prepare('DELETE FROM time_off WHERE id = ?').bind(params[0]).run()
  return json({ ok: true })
})

// ---------------------------------------------------------------- calendar

route('GET', 'calendar', async ({ env, url }) => {
  const from = dayParam(url, 'from')
  const to = dayParam(url, 'to')
  if (daysBetween(from, to) > 45 || daysBetween(from, to) < 0) fail(400, 'Rango de fechas no válido')
  const fromIso = toIso(from, 0)
  const toIsoStr = toIso(addDays(to, 1), 0)
  const [appointments, off] = await Promise.all([
    loadAppointments(env.DB, 'a.starts_at < ? AND a.ends_at > ?', [toIsoStr, fromIso]),
    env.DB.prepare('SELECT * FROM time_off WHERE starts_at < ? AND ends_at > ? ORDER BY starts_at').bind(toIsoStr, fromIso).all<Record<string, unknown>>(),
  ])
  return json({ appointments, timeOff: off.results.map(toTimeOff) })
})

route('GET', 'slots', async ({ env, url }) => {
  const day = dayParam(url, 'day')
  // extra = minutes of one-off (custom) services, which have no catalog id.
  const extra = Math.min(600, Math.max(0, Number(url.searchParams.get('extra')) || 0))
  const ids = (url.searchParams.get('services') ?? '').split(',').filter(Boolean)
  const services = ids.length || !extra ? await resolveServices(env.DB, ids) : []
  const ctx = await loadScheduleContext(env.DB)
  const duration = totalDuration(services) + extra
  const slots = await slotsForDays(env.DB, ctx, [day], duration, { ignoreNotice: true, excludeAppointmentId: url.searchParams.get('exclude') ?? undefined })
  return json({ day, durationMin: duration, slots: slots[day] })
})

// ---------------------------------------------------------------- appointments

/**
 * One-off services typed in while booking. They become appointment lines with no catalog id,
 * so they are charged and counted like any other service.
 */
function customServices(input: unknown): Service[] {
  if (input == null) return []
  if (!Array.isArray(input) || input.length > 3) fail(400, 'Máximo 3 servicios personalizados')
  return (input as CustomServiceInput[]).map(c => {
    const name = str(c?.name, 80)
    const price = int(c?.price)
    const durationMin = int(c?.durationMin)
    if (!name || name.length < 2) fail(400, 'Escribe el nombre del servicio personalizado')
    if (price == null || price < 0 || price > 10_000_000) fail(400, `Escribe el precio de “${name}”`)
    if (durationMin == null || durationMin < 15 || durationMin > 600) fail(400, `Elige cuánto dura “${name}”`)
    return {
      id: null as unknown as string,
      categoryId: '',
      kind: 'service',
      name: name!,
      description: null,
      price,
      durationMin: durationMin!,
      durationConfirmed: true,
      retouchDays: null,
      bookableOnline: false,
      depositRule: 'inherit',
      active: true,
      sort: 0,
    }
  })
}

/** Catalog services (may be empty when there are custom ones) + custom services. */
async function bookingServices(db: D1Database, ids: unknown, custom: unknown): Promise<Service[]> {
  const extra = customServices(custom)
  const list = Array.isArray(ids) ? ids : []
  if (!list.length && extra.length) return extra
  const catalog = await resolveServices(db, list)
  return [...catalog.filter(s => s.kind === 'service'), ...extra, ...catalog.filter(s => s.kind === 'addon')]
}

const getAppointment = async (db: D1Database, id: string) => {
  const [a] = await loadAppointments(db, 'a.id = ?', [id])
  return a ?? fail(404, 'Cita no encontrada')
}

/** Every upcoming appointment (not cancelled), in order: the "Lista" view of the agenda. */
route('GET', 'appointments/upcoming', async ({ env }) =>
  json(await loadAppointments(env.DB, "a.ends_at > ? AND a.status IN ('pending','confirmed','arrived')", [now()])),
)

route('GET', 'appointments/([\\w-]+)', async ({ env, params }) => json(await getAppointment(env.DB, params[0])))

route('POST', 'appointments', async ({ request, env }) => {
  const b = await readBody<{ clientId: string; serviceIds: string[]; customServices: CustomServiceInput[]; startsAt: string; note: string; confirmed: boolean; deposit: { required: boolean; amount: number | null } | null; force: boolean; complimentary: boolean; past: { amount: number; method: PaymentMethod } | null }>(request)
  const client = await env.DB.prepare('SELECT id, deposit_rule FROM clients WHERE id = ?').bind(String(b.clientId)).first<{ id: string; deposit_rule: string }>()
  if (!client) fail(400, 'Elige o crea la clienta')
  const ctx = await loadScheduleContext(env.DB)
  const services = await bookingServices(env.DB, b.serviceIds, b.customServices)
  // An appointment that already happened (registered afterwards), with what she was paid.
  if (b.past) return json(await createPastAppointment(env.DB, ctx, client!, services, b))
  const appointment = await createAppointment(env.DB, ctx, {
    clientId: client!.id,
    clientRule: client!.deposit_rule as 'inherit',
    services,
    startsAt: String(b.startsAt),
    source: 'admin',
    status: b.confirmed === false ? 'pending' : 'confirmed',
    clientNote: null,
    internalNote: str(b.note, 1000),
    // A gift never asks for a deposit.
    deposit: b.complimentary ? { required: false, amount: null } : b.deposit ? { required: !!b.deposit.required, amount: b.deposit.required ? int(b.deposit.amount) : null } : undefined,
    allowOverlap: !!b.force,
    ignoreHours: !!b.force,
  })
  if (b.complimentary) {
    await env.DB.prepare('UPDATE appointments SET complimentary = 1 WHERE id = ?').bind(appointment.id).run()
    return json(await getAppointment(env.DB, appointment.id))
  }
  return json(appointment)
})

/**
 * Registers an appointment that already happened (e.g. yesterday's walk-in, written down today).
 * It is saved as completed, with its payment dated on the day of the appointment so the money
 * lands in the right day/month. No availability check: it already happened.
 */
async function createPastAppointment(
  db: D1Database,
  ctx: Awaited<ReturnType<typeof loadScheduleContext>>,
  client: { id: string; deposit_rule: string },
  services: Service[],
  b: { startsAt?: string; note?: string; complimentary?: boolean; past?: { amount: number; method: PaymentMethod } | null },
) {
  const start = new Date(String(b.startsAt))
  if (Number.isNaN(start.getTime())) fail(400, 'Hora no válida')
  if (start.getTime() > Date.now() + 60_000) fail(400, 'Esa hora aún no ha llegado. Para una cita futura usa "Agendar".')
  if (Date.now() - start.getTime() > 400 * 86_400_000) fail(400, 'Solo puedes registrar citas de los últimos 12 meses')
  const amount = b.complimentary ? 0 : int(b.past?.amount)
  const method = b.past?.method as PaymentMethod
  if (!b.complimentary && (amount == null || amount < 0 || !METHODS.includes(method))) fail(400, 'Escribe cuánto te pagó y cómo')

  const appointment = await createAppointment(db, ctx, {
    clientId: client.id,
    clientRule: client.deposit_rule as 'inherit',
    services,
    startsAt: start.toISOString(),
    source: 'admin',
    status: 'confirmed',
    clientNote: null,
    internalNote: str(b.note, 1000),
    deposit: { required: false, amount: null },
    allowOverlap: true,
    ignoreHours: true,
  })
  const paidAt = start.toISOString()
  const doneAt = new Date(start.getTime() + totalDuration(services) * 60_000).toISOString()
  const stmts = [
    db.prepare("UPDATE appointments SET status = 'completed', confirmed_at = ?, completed_at = ?, complimentary = ? WHERE id = ?").bind(paidAt, doneAt, b.complimentary ? 1 : 0, appointment.id),
  ]
  if (!b.complimentary)
    stmts.push(
      db
        .prepare("INSERT INTO payments (id, appointment_id, client_id, kind, amount, tip, method, note, paid_at, created_at) VALUES (?, ?, ?, 'service', ?, 0, ?, NULL, ?, ?)")
        .bind(uid(), appointment.id, client.id, amount, method, paidAt, now()),
    )
  await db.batch(stmts)
  return getAppointment(db, appointment.id)
}

route('PATCH', 'appointments/([\\w-]+)', async ({ request, env, params }) => {
  const current = await getAppointment(env.DB, params[0])
  const b = await readBody<{ startsAt: string; serviceIds: string[]; internalNote: string | null; depositAmount: number | null; depositRequired: boolean; force: boolean; complimentary: boolean }>(request)
  const stmts: D1PreparedStatement[] = []
  const ts = now()
  if (b.startsAt !== undefined || b.serviceIds !== undefined) {
    if (['completed', 'cancelled', 'no_show'].includes(current.status)) fail(400, 'Esta cita ya terminó; crea una nueva')
    // Custom (one-off) lines have no catalog id: they are kept when the catalog services change.
    const keptCustom = current.services.filter(x => !x.serviceId).map(x => ({ name: x.name, price: x.price ?? 0, durationMin: x.durationMin }))
    const services = b.serviceIds ? await bookingServices(env.DB, b.serviceIds, keptCustom) : null
    const duration = services ? totalDuration(services) : current.services.reduce((s, x) => s + x.durationMin, 0)
    const start = new Date(b.startsAt ?? current.startsAt)
    if (Number.isNaN(start.getTime())) fail(400, 'Hora no válida')
    const ctx = await loadScheduleContext(env.DB)
    const day = localDay(start)
    if (!b.force) {
      const slots = (await slotsForDays(env.DB, ctx, [day], duration, { ignoreNotice: true, excludeAppointmentId: current.id }))[day]
      if (!slots.includes(start.toISOString())) fail(409, 'Ese horario se cruza con otra cita, un bloqueo o está fuera de tu horario.')
    }
    const end = new Date(start.getTime() + (duration + ctx.settings.booking.bufferMin) * 60_000)
    stmts.push(env.DB.prepare('UPDATE appointments SET starts_at = ?, ends_at = ?, updated_at = ? WHERE id = ?').bind(start.toISOString(), end.toISOString(), ts, current.id))
    if (services) {
      stmts.push(env.DB.prepare('DELETE FROM appointment_services WHERE appointment_id = ?').bind(current.id))
      services.forEach((s, i) =>
        stmts.push(
          env.DB.prepare('INSERT INTO appointment_services (appointment_id, service_id, name, kind, price, duration_min, sort) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(current.id, s.id, s.name, s.kind, s.price, s.durationMin, i),
        ),
      )
      stmts.push(env.DB.prepare('UPDATE appointments SET expected_total = ? WHERE id = ?').bind(totalPrice(services), current.id))
    }
  }
  if (b.internalNote !== undefined) stmts.push(env.DB.prepare('UPDATE appointments SET internal_note = ?, updated_at = ? WHERE id = ?').bind(str(b.internalNote, 1000), ts, current.id))
  if (b.depositRequired !== undefined) {
    const required = !!b.depositRequired
    const amount = required ? (int(b.depositAmount) ?? current.depositAmount) : null
    const status = required ? (current.depositStatus === 'none' ? 'pending' : current.depositStatus) : 'none'
    stmts.push(env.DB.prepare('UPDATE appointments SET deposit_required = ?, deposit_amount = ?, deposit_status = ?, updated_at = ? WHERE id = ?').bind(required ? 1 : 0, amount, status, ts, current.id))
  }
  if (b.complimentary !== undefined) {
    if (current.status === 'completed') fail(400, 'Esta cita ya se cerró; no se puede cambiar')
    const gift = !!b.complimentary
    stmts.push(env.DB.prepare('UPDATE appointments SET complimentary = ?, updated_at = ? WHERE id = ?').bind(gift ? 1 : 0, ts, current.id))
    // A pending deposit request makes no sense for a gift (a received one stays, it's real money).
    if (gift && current.depositStatus === 'pending') stmts.push(env.DB.prepare("UPDATE appointments SET deposit_required = 0, deposit_amount = NULL, deposit_status = 'none' WHERE id = ?").bind(current.id))
  }
  if (stmts.length) await env.DB.batch(stmts)
  return json(await getAppointment(env.DB, current.id))
})

/**
 * Change what was done in an appointment (e.g. the client asked for one more service while she was
 * there). Works before, during and after the appointment: no availability check, only the end time
 * and total move. On a closed (completed) appointment the extra money can be charged in the same step;
 * it counts on the appointment's day.
 */
route('POST', 'appointments/([\\w-]+)/services', async ({ request, env, params }) => {
  const current = await getAppointment(env.DB, params[0])
  if (current.status === 'cancelled' || current.status === 'no_show') fail(400, 'Esta cita está cancelada; reactívala primero')
  const b = await readBody<{ serviceIds: string[]; customServices: CustomServiceInput[]; extraPayment: { amount: number; method: PaymentMethod } | null }>(request)
  const services = await bookingServices(env.DB, b.serviceIds, b.customServices)
  if (!services.length) fail(400, 'Elige al menos un servicio')
  const ctx = await loadScheduleContext(env.DB)
  const ts = now()
  const end = new Date(new Date(current.startsAt).getTime() + (totalDuration(services) + ctx.settings.booking.bufferMin) * 60_000).toISOString()
  const stmts: D1PreparedStatement[] = [
    env.DB.prepare('DELETE FROM appointment_services WHERE appointment_id = ?').bind(current.id),
    ...services.map((s, i) =>
      env.DB.prepare('INSERT INTO appointment_services (appointment_id, service_id, name, kind, price, duration_min, sort) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(current.id, s.id, s.name, s.kind, s.price, s.durationMin, i),
    ),
    env.DB.prepare('UPDATE appointments SET ends_at = ?, expected_total = ?, updated_at = ? WHERE id = ?').bind(end, totalPrice(services), ts, current.id),
  ]
  if (b.extraPayment) {
    if (current.status !== 'completed' || current.complimentary) fail(400, 'El cobro extra es solo para citas ya cobradas')
    const amount = int(b.extraPayment.amount)
    const method = b.extraPayment.method
    if (amount == null || amount <= 0 || amount > 10_000_000 || !METHODS.includes(method)) fail(400, 'Escribe cuánto te pagó de más y cómo')
    const paidAt = localDay(current.startsAt) < todayLocal() ? current.startsAt : ts
    stmts.push(
      env.DB.prepare("INSERT INTO payments (id, appointment_id, client_id, kind, amount, tip, method, note, paid_at, created_at) VALUES (?, ?, ?, 'service', ?, 0, ?, ?, ?, ?)").bind(
        uid(),
        current.id,
        current.clientId,
        amount,
        method,
        'Servicio agregado',
        paidAt,
        ts,
      ),
    )
  }
  await env.DB.batch(stmts)
  return json(await getAppointment(env.DB, current.id))
})

const TRANSITIONS: Record<AppointmentStatus, AppointmentStatus[]> = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['arrived', 'no_show', 'cancelled', 'pending'],
  arrived: ['completed', 'confirmed', 'cancelled'],
  completed: ['arrived'],
  no_show: ['confirmed'],
  cancelled: ['confirmed'],
}

route('POST', 'appointments/([\\w-]+)/status', async ({ request, env, params }) => {
  const current = await getAppointment(env.DB, params[0])
  const b = await readBody<{ status: AppointmentStatus; reason: string }>(request)
  const next = b.status as AppointmentStatus
  if (!TRANSITIONS[current.status]?.includes(next)) fail(400, 'Ese cambio de estado no es posible')
  if (current.status === 'cancelled' && next === 'confirmed') {
    // Reactivating needs the slot to still be free.
    const ctx = await loadScheduleContext(env.DB)
    const day = localDay(current.startsAt)
    const duration = current.services.reduce((s, x) => s + x.durationMin, 0)
    const slots = (await slotsForDays(env.DB, ctx, [day], duration, { ignoreNotice: true, excludeAppointmentId: current.id }))[day]
    if (!slots.includes(current.startsAt)) fail(409, 'Ese horario ya está ocupado. Reprograma la cita.')
  }
  const ts = now()
  await env.DB.prepare(
    `UPDATE appointments SET status = ?, updated_at = ?,
      confirmed_at = CASE WHEN ? = 'confirmed' AND confirmed_at IS NULL THEN ? ELSE confirmed_at END,
      completed_at = CASE WHEN ? = 'completed' THEN ? ELSE completed_at END,
      cancel_reason = CASE WHEN ? = 'cancelled' THEN ? ELSE cancel_reason END,
      cancelled_by = CASE WHEN ? = 'cancelled' THEN 'owner' ELSE cancelled_by END,
      deposit_status = CASE WHEN ? = 'no_show' AND deposit_status = 'received' THEN 'forfeited' ELSE deposit_status END
     WHERE id = ?`,
  )
    .bind(next, ts, next, ts, next, ts, next, str(b.reason, 300), next, next, current.id)
    .run()
  return json(await getAppointment(env.DB, current.id))
})

route('POST', 'appointments/([\\w-]+)/deposit', async ({ request, env, params }) => {
  const current = await getAppointment(env.DB, params[0])
  const b = await readBody<{ status: 'received' | 'pending' | 'refunded'; method: PaymentMethod; amount: number }>(request)
  if (!current.depositRequired) fail(400, 'Esta cita no tiene abono')
  const stmts: D1PreparedStatement[] = []
  const ts = now()
  if (b.status === 'received') {
    if (current.depositStatus === 'received') fail(400, 'El abono ya estaba registrado')
    const amount = int(b.amount) ?? current.depositAmount
    if (!amount || amount <= 0) fail(400, 'Escribe el valor del abono')
    const method = METHODS.includes(b.method as PaymentMethod) ? b.method : 'nequi'
    stmts.push(
      env.DB.prepare("INSERT INTO payments (id, appointment_id, client_id, kind, amount, tip, method, paid_at, created_at) VALUES (?, ?, ?, 'deposit', ?, 0, ?, ?, ?)").bind(uid(), current.id, current.clientId, amount, method, ts, ts),
    )
    stmts.push(
      env.DB.prepare(
        "UPDATE appointments SET deposit_status = 'received', deposit_amount = ?, status = CASE WHEN status = 'pending' THEN 'confirmed' ELSE status END, confirmed_at = COALESCE(confirmed_at, ?), updated_at = ? WHERE id = ?",
      ).bind(amount, ts, ts, current.id),
    )
  } else if (b.status === 'refunded') {
    if (current.depositStatus !== 'received' && current.depositStatus !== 'forfeited') fail(400, 'No hay abono recibido para devolver')
    stmts.push(
      env.DB.prepare("INSERT INTO payments (id, appointment_id, client_id, kind, amount, tip, method, paid_at, created_at) VALUES (?, ?, ?, 'refund', ?, 0, ?, ?, ?)").bind(
        uid(),
        current.id,
        current.clientId,
        -(current.depositAmount ?? 0),
        METHODS.includes(b.method as PaymentMethod) ? b.method : 'nequi',
        ts,
        ts,
      ),
    )
    stmts.push(env.DB.prepare("UPDATE appointments SET deposit_status = 'refunded', updated_at = ? WHERE id = ?").bind(ts, current.id))
  } else fail(400, 'Acción no válida')
  await env.DB.batch(stmts)
  return json(await getAppointment(env.DB, current.id))
})

route('POST', 'appointments/([\\w-]+)/checkout', async ({ request, env, params }) => {
  const current = await getAppointment(env.DB, params[0])
  if (['cancelled', 'no_show'].includes(current.status)) fail(400, 'Esta cita está cancelada')
  if (current.status === 'completed') fail(400, 'Esta cita ya se cobró')
  const b = await readBody<{ parts: { amount: number; method: PaymentMethod }[]; tip: number; note: string }>(request)
  if (current.complimentary) {
    // Gift: the appointment is closed without any payment.
    const ts = now()
    await env.DB.prepare("UPDATE appointments SET status = 'completed', completed_at = ?, updated_at = ? WHERE id = ?").bind(ts, ts, current.id).run()
    return json(await getAppointment(env.DB, current.id))
  }
  const parts = Array.isArray(b.parts) ? b.parts : []
  if (!parts.length || parts.length > 3) fail(400, 'Escribe cuánto te pagaron')
  for (const p of parts) if (!Number.isInteger(p.amount) || p.amount < 0 || !METHODS.includes(p.method)) fail(400, 'Revisa los valores del cobro')
  const tip = int(b.tip) ?? 0
  if (tip < 0) fail(400, 'Propina no válida')
  const ts = now()
  // Charged on a later day (she forgot to close it): the money counts on the appointment's day.
  const paidAt = localDay(current.startsAt) < todayLocal() ? current.startsAt : ts
  const stmts = parts
    .filter(p => p.amount > 0 || parts.length === 1)
    .map((p, i) =>
      env.DB.prepare("INSERT INTO payments (id, appointment_id, client_id, kind, amount, tip, method, note, paid_at, created_at) VALUES (?, ?, ?, 'service', ?, ?, ?, ?, ?, ?)").bind(
        uid(),
        current.id,
        current.clientId,
        p.amount,
        i === 0 ? tip : 0,
        p.method,
        str(b.note, 300),
        paidAt,
        ts,
      ),
    )
  stmts.push(env.DB.prepare("UPDATE appointments SET status = 'completed', completed_at = ?, updated_at = ? WHERE id = ?").bind(ts, ts, current.id))
  await env.DB.batch(stmts)
  return json(await getAppointment(env.DB, current.id))
})

route('POST', 'messages', async ({ request, env }) => {
  const b = await readBody<{ template: string; clientId: string; appointmentId: string | null }>(request)
  const template = str(b.template, 40) ?? fail(400, 'Mensaje no válido')
  await env.DB.prepare('INSERT INTO message_log (id, template, client_id, appointment_id, sent_at) VALUES (?, ?, ?, ?, ?)')
    .bind(uid(), template, str(b.clientId, 60), str(b.appointmentId, 60), now())
    .run()
  return json({ ok: true })
})

// ---------------------------------------------------------------- clients

async function clientRows(db: D1Database, where = '1 = 1', binds: unknown[] = []): Promise<ClientListItem[]> {
  const ts = now()
  const { results } = await db
    .prepare(
      `SELECT c.*,
        (SELECT COUNT(*) FROM appointments a WHERE a.client_id = c.id AND a.status = 'completed') AS visits,
        (SELECT MAX(a.starts_at) FROM appointments a WHERE a.client_id = c.id AND a.status = 'completed') AS last_visit,
        (SELECT MIN(a.starts_at) FROM appointments a WHERE a.client_id = c.id AND a.status IN ('pending','confirmed') AND a.starts_at > ?) AS next_appointment,
        (SELECT COUNT(*) FROM appointments a WHERE a.client_id = c.id AND a.status = 'no_show') AS no_shows
       FROM clients c WHERE ${where} ORDER BY c.name COLLATE NOCASE LIMIT 1000`,
    )
    .bind(ts, ...binds)
    .all<Record<string, unknown>>()
  return results.map(r => ({
    ...toClient(r),
    visits: r.visits as number,
    lastVisit: (r.last_visit as string) ?? null,
    nextAppointment: (r.next_appointment as string) ?? null,
    noShows: r.no_shows as number,
  }))
}

route('GET', 'clients', async ({ env, url }) => {
  const q = searchKey(url.searchParams.get('q') ?? '')
  const digits = q.replace(/\D/g, '')
  const list = q ? await clientRows(env.DB, 'c.search LIKE ?', [`%${digits.length >= 3 && digits.length === q.replace(/\s/g, '').length ? digits : q}%`]) : await clientRows(env.DB)
  return json(list)
})

const clientFields = (b: Record<string, unknown>) => {
  const out: Record<string, unknown> = {}
  if ('name' in b) out.name = str(b.name, 80) ?? fail(400, 'Escribe el nombre de la clienta')
  if ('phone' in b) out.phone = normalizePhone(String(b.phone ?? '')) ?? fail(400, 'El número de WhatsApp no es válido')
  if ('birthday' in b) {
    const v = b.birthday === null || b.birthday === '' ? null : String(b.birthday)
    if (v && !/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(v)) fail(400, 'Cumpleaños no válido')
    out.birthday = v
  }
  if ('notes' in b) out.notes = str(b.notes, 2000)
  if ('tags' in b) out.tags = JSON.stringify(Array.isArray(b.tags) ? (b.tags as unknown[]).map(t => String(t).slice(0, 30)).slice(0, 10) : [])
  if ('depositRule' in b) out.deposit_rule = ['inherit', 'always', 'never'].includes(b.depositRule as string) ? b.depositRule : 'inherit'
  return out
}

/**
 * A number already used by another client: refused unless Tatiana confirms they share it
 * (family). Then this client gets "<number>-N", a separate record with the same WhatsApp.
 */
async function phoneForClient(db: D1Database, phone: string, share: boolean, exceptId?: string): Promise<string> {
  const { results } = await db
    .prepare('SELECT id, name, phone FROM clients WHERE (phone = ? OR phone LIKE ?) AND id != ? ORDER BY phone')
    .bind(phone, `${phone}-%`, exceptId ?? '')
    .all<{ id: string; name: string; phone: string }>()
  if (!results.length) return phone
  if (!share) fail(409, `Ese WhatsApp ya es de ${results[0].name}`)
  const used = new Set(results.map(r => r.phone))
  if (!used.has(phone)) return phone
  let n = 2
  while (used.has(`${phone}-${n}`)) n++
  return `${phone}-${n}`
}

route('POST', 'clients', async ({ request, env }) => {
  const body = await readBody<Record<string, unknown>>(request)
  const f = clientFields(body)
  if (!f.name || !f.phone) fail(400, 'Escribe el nombre y el WhatsApp')
  f.phone = await phoneForClient(env.DB, f.phone as string, body.sharePhone === true)
  const id = uid()
  const cols = { id, ...f, search: searchKey(`${f.name} ${f.phone}`), source: 'admin', created_at: now(), updated_at: now() }
  const keys = Object.keys(cols)
  await env.DB.prepare(`INSERT INTO clients (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`)
    .bind(...Object.values(cols))
    .run()
  const [client] = await clientRows(env.DB, 'c.id = ?', [id])
  return json(client)
})

/** Groups of clients that look like the same person (same name, or same first + last name). */
route('GET', 'clients/duplicates', async ({ env }) => {
  const all = await clientRows(env.DB)
  const parent = new Map<string, string>()
  const find = (x: string): string => (parent.get(x) === x ? x : find(parent.get(x)!))
  const union = (a: string, b: string) => parent.set(find(a), find(b))
  all.forEach(c => parent.set(c.id, c.id))
  const byKey = new Map<string, string>()
  for (const c of all) {
    const words = searchKey(c.name).replace(/[^a-z0-9ñ ]/g, ' ').split(/\s+/).filter(Boolean)
    const keys = [words.join(' ')]
    if (words.length >= 2) keys.push(`${words[0]}|${words[words.length - 1]}`, `${words[0]} ${words[1]}|first-two`)
    for (const k of keys) {
      if (!k) continue
      const other = byKey.get(k)
      if (other) union(c.id, other)
      else byKey.set(k, c.id)
    }
  }
  const groups = new Map<string, ClientListItem[]>()
  for (const c of all) groups.set(find(c.id), [...(groups.get(find(c.id)) ?? []), c])
  return json([...groups.values()].filter(g => g.length > 1).map(g => g.sort((a, b) => b.visits - a.visits || a.createdAt.localeCompare(b.createdAt))))
})

route('GET', 'clients/([\\w-]+)', async ({ env, params }) => {
  const [client] = await clientRows(env.DB, 'c.id = ?', [params[0]])
  if (!client) fail(404, 'Clienta no encontrada')
  const [appointments, spent] = await Promise.all([
    loadAppointments(env.DB, 'a.client_id = ?', [client.id], 'a.starts_at DESC'),
    env.DB.prepare("SELECT COALESCE(SUM(amount), 0) AS total FROM payments WHERE client_id = ? AND kind != 'deposit'").bind(client.id).first<{ total: number }>(),
  ])
  const done = appointments.filter(a => a.status === 'completed').map(a => localDay(a.startsAt))
  const gaps = done.slice(0, -1).map((d, i) => daysBetween(done[i + 1], d))
  const photos = await env.DB.prepare("SELECT * FROM appointment_photos WHERE client_id = ? AND kind = 'result' ORDER BY created_at DESC").bind(client.id).all<Record<string, unknown>>()
  const detail: ClientDetail = {
    ...client,
    totalSpent: spent?.total ?? 0,
    avgDaysBetween: gaps.length ? Math.round(gaps.reduce((s, g) => s + g, 0) / gaps.length) : null,
    appointments,
    photos: photos.results.map(toAppointmentPhoto),
  }
  return json(detail)
})

route('PATCH', 'clients/([\\w-]+)', async ({ request, env, params }) => {
  const body = await readBody<Record<string, unknown>>(request)
  const f = clientFields(body)
  const row = await env.DB.prepare('SELECT name, phone FROM clients WHERE id = ?').bind(params[0]).first<{ name: string; phone: string }>()
  if (!row) fail(404, 'Clienta no encontrada')
  if (f.phone && f.phone === contactPhone(row!.phone))
    delete f.phone // same WhatsApp: keep the stored form
  else if (f.phone) f.phone = await phoneForClient(env.DB, f.phone as string, body.sharePhone === true, params[0])
  if (!Object.keys(f).length) return json({ ok: true })
  f.search = searchKey(`${f.name ?? row!.name} ${f.phone ?? row!.phone}`)
  f.updated_at = now()
  await env.DB.prepare(`UPDATE clients SET ${Object.keys(f).map(k => `${k} = ?`).join(', ')} WHERE id = ?`)
    .bind(...Object.values(f), params[0])
    .run()
  return json({ ok: true })
})

/** Ids of the client's appointments + the photo keys that may need deleting from storage. */
async function clientFootprint(db: D1Database, clientId: string) {
  const [appts, photos] = await Promise.all([
    db.prepare('SELECT id FROM appointments WHERE client_id = ?').bind(clientId).all<{ id: string }>(),
    db.prepare('SELECT DISTINCT r2_key FROM appointment_photos WHERE client_id = ? OR appointment_id IN (SELECT id FROM appointments WHERE client_id = ?)').bind(clientId, clientId).all<{ r2_key: string }>(),
  ])
  return { appointmentIds: appts.results.map(r => r.id), photoKeys: photos.results.map(r => r.r2_key) }
}

/*
 * Deletes a client with her appointments and photos. Payments are kept (money history stays right)
 * but no longer point to her. Refused while she has upcoming appointments.
 */
route('DELETE', 'clients/([\\w-]+)', async ({ env, params }) => {
  const id = params[0]
  const row = await env.DB.prepare('SELECT name FROM clients WHERE id = ?').bind(id).first<{ name: string }>()
  if (!row) fail(404, 'Clienta no encontrada')
  const upcoming = await env.DB.prepare("SELECT COUNT(*) AS n FROM appointments WHERE client_id = ? AND status IN ('pending','confirmed','arrived') AND ends_at > ?").bind(id, now()).first<{ n: number }>()
  if (upcoming?.n) fail(409, `${row!.name} tiene ${upcoming.n === 1 ? 'una cita próxima' : `${upcoming.n} citas próximas`}. ${upcoming.n === 1 ? 'Cancélala' : 'Cancélalas'} primero.`)
  const { photoKeys } = await clientFootprint(env.DB, id)
  const inAppts = 'SELECT id FROM appointments WHERE client_id = ?'
  await env.DB.batch([
    env.DB.prepare(`UPDATE payments SET client_id = NULL, appointment_id = NULL WHERE client_id = ? OR appointment_id IN (${inAppts})`).bind(id, id),
    env.DB.prepare(`DELETE FROM message_log WHERE client_id = ? OR appointment_id IN (${inAppts})`).bind(id, id),
    env.DB.prepare(`DELETE FROM appointment_photos WHERE client_id = ? OR appointment_id IN (${inAppts})`).bind(id, id),
    env.DB.prepare(`DELETE FROM appointment_services WHERE appointment_id IN (${inAppts})`).bind(id),
    env.DB.prepare('DELETE FROM appointments WHERE client_id = ?').bind(id),
    env.DB.prepare('DELETE FROM clients WHERE id = ?').bind(id),
  ])
  for (const k of photoKeys) await deleteIfUnused(env, k)
  return json({ ok: true })
})

/**
 * Merges `sourceId` into this client: appointments, payments, photos and message history move over,
 * missing data is filled in, and the duplicate is deleted. The other number is kept in the notes.
 */
route('POST', 'clients/([\\w-]+)/merge', async ({ request, env, params }) => {
  const targetId = params[0]
  const { sourceId } = await readBody<{ sourceId: string }>(request)
  if (!sourceId || sourceId === targetId) fail(400, 'Elige otra clienta para unir')
  const [target, source] = await Promise.all([
    env.DB.prepare('SELECT * FROM clients WHERE id = ?').bind(targetId).first<Record<string, unknown>>(),
    env.DB.prepare('SELECT * FROM clients WHERE id = ?').bind(String(sourceId)).first<Record<string, unknown>>(),
  ])
  if (!target || !source) fail(404, 'Clienta no encontrada')
  const t = toClient(target!)
  const src = toClient(source!)
  const notes = [t.notes, src.notes, contactPhone(src.phone) !== contactPhone(t.phone) ? `Otro número: ${formatPhone(src.phone)}` : null].filter(Boolean).join('\n').slice(0, 2000) || null
  const tags = JSON.stringify([...new Set([...t.tags, ...src.tags])].slice(0, 10))
  const rule = t.depositRule !== 'inherit' ? t.depositRule : src.depositRule
  await env.DB.batch([
    env.DB.prepare('UPDATE appointments SET client_id = ? WHERE client_id = ?').bind(targetId, src.id),
    env.DB.prepare('UPDATE payments SET client_id = ? WHERE client_id = ?').bind(targetId, src.id),
    env.DB.prepare('UPDATE message_log SET client_id = ? WHERE client_id = ?').bind(targetId, src.id),
    env.DB.prepare('UPDATE appointment_photos SET client_id = ? WHERE client_id = ?').bind(targetId, src.id),
    env.DB.prepare('UPDATE clients SET notes = ?, tags = ?, birthday = ?, deposit_rule = ?, updated_at = ? WHERE id = ?').bind(notes, tags, t.birthday ?? src.birthday, rule, now(), targetId),
    env.DB.prepare('DELETE FROM clients WHERE id = ?').bind(src.id),
  ])
  return json({ ok: true })
})

// ---------------------------------------------------------------- today

route('GET', 'today', async ({ env }) => {
  const day = todayLocal()
  const tomorrow = addDays(day, 1)
  const ts = now()
  const [pending, todayList, tomorrowList, income, catalog, retouchRows, clients, lowSupplies] = await Promise.all([
    loadAppointments(env.DB, "a.status = 'pending' AND a.ends_at > ?", [ts]),
    loadAppointments(env.DB, "a.starts_at >= ? AND a.starts_at < ? AND a.status != 'cancelled'", [toIso(day, 0), toIso(tomorrow, 0)]),
    loadAppointments(env.DB, "a.starts_at >= ? AND a.starts_at < ? AND a.status IN ('pending','confirmed')", [toIso(tomorrow, 0), toIso(addDays(day, 2), 0)]),
    env.DB.prepare('SELECT COALESCE(SUM(amount + tip), 0) AS total FROM payments WHERE paid_at >= ? AND paid_at < ?').bind(toIso(day, 0), toIso(tomorrow, 0)).first<{ total: number }>(),
    loadCatalog(env.DB),
    env.DB.prepare(
      `SELECT a.client_id, c.name, c.phone, a.starts_at, s.retouch_days, aps.name AS service
       FROM appointments a JOIN clients c ON c.id = a.client_id
       JOIN appointment_services aps ON aps.appointment_id = a.id
       JOIN services s ON s.id = aps.service_id
       WHERE a.status = 'completed' AND s.retouch_days IS NOT NULL AND a.starts_at > ?
       ORDER BY a.starts_at DESC`,
    )
      .bind(toIso(addDays(day, -120), 0))
      .all<{ client_id: string; name: string; phone: string; starts_at: string; retouch_days: number; service: string }>(),
    env.DB.prepare('SELECT id, name, phone, birthday FROM clients WHERE birthday IS NOT NULL').all<{ id: string; name: string; phone: string; birthday: string }>(),
    env.DB.prepare('SELECT id, name, stock, unit FROM supplies WHERE active = 1 AND min_stock > 0 AND stock <= min_stock ORDER BY name COLLATE NOCASE').all<{ id: string; name: string; stock: number; unit: string }>(),
  ])

  // Retouch: latest completed visit per client; due within the next 7 days or overdue up to 30, with nothing booked.
  const upcoming = new Set(
    (await env.DB.prepare("SELECT DISTINCT client_id FROM appointments WHERE status IN ('pending','confirmed') AND starts_at > ?").bind(ts).all<{ client_id: string }>()).results.map(r => r.client_id),
  )
  const seen = new Set<string>()
  const retouch: TodayData['retouch'] = []
  for (const r of retouchRows.results) {
    if (seen.has(r.client_id)) continue
    seen.add(r.client_id)
    if (upcoming.has(r.client_id)) continue
    const dueDay = addDays(localDay(r.starts_at), r.retouch_days)
    const diff = daysBetween(day, dueDay)
    if (diff <= 7 && diff >= -30) retouch.push({ id: r.client_id, name: r.name, phone: r.phone, lastVisit: r.starts_at, service: r.service, dueDay })
  }
  retouch.sort((a, b) => a.dueDay.localeCompare(b.dueDay))

  const week = Array.from({ length: 7 }, (_, i) => addDays(day, i).slice(5))
  const birthdays = clients.results.filter(c => week.includes(c.birthday)).sort((a, b) => week.indexOf(a.birthday) - week.indexOf(b.birthday))

  const active = catalog.services.filter(s => s.active)
  const waitlist = await loadWaitlist(env)
  const data: TodayData = {
    day,
    pending,
    today: todayList,
    tomorrow: tomorrowList,
    incomeToday: income?.total ?? 0,
    birthdays,
    retouch: retouch.slice(0, 20),
    missingPrices: active.filter(s => s.price == null).length,
    unconfirmedDurations: active.filter(s => !s.durationConfirmed).length,
    lowSupplies: lowSupplies.results,
    waitlistWithSpace: waitlist.filter(w => w.hasSpace && w.status === 'waiting'),
    waitlistCount: waitlist.length,
  }
  return json(data)
})

// ---------------------------------------------------------------- money

route('GET', 'money', async ({ env, url }) => {
  const from = dayParam(url, 'from')
  const to = dayParam(url, 'to')
  if (daysBetween(from, to) < 0 || daysBetween(from, to) > 400) fail(400, 'Rango de fechas no válido')
  const a = toIso(from, 0)
  const b = toIso(addDays(to, 1), 0)
  const span = daysBetween(from, to) + 1
  const pa = toIso(addDays(from, -span), 0)

  const [payments, expenses, services, top, counts, prevPay, prevExp, gifts, other, prevOther] = await Promise.all([
    env.DB.prepare('SELECT p.*, c.name AS client_name FROM payments p LEFT JOIN clients c ON c.id = p.client_id WHERE p.paid_at >= ? AND p.paid_at < ? ORDER BY p.paid_at DESC').bind(a, b).all<Record<string, unknown>>(),
    env.DB.prepare('SELECT * FROM expenses WHERE spent_at >= ? AND spent_at < ? ORDER BY spent_at DESC').bind(a, b).all<Record<string, unknown>>(),
    env.DB.prepare(
      "SELECT aps.name, COUNT(*) AS count, COALESCE(SUM(CASE WHEN ap.complimentary = 1 THEN 0 ELSE aps.price END), 0) AS total FROM appointment_services aps JOIN appointments ap ON ap.id = aps.appointment_id WHERE ap.status = 'completed' AND ap.starts_at >= ? AND ap.starts_at < ? GROUP BY aps.name ORDER BY count DESC LIMIT 8",
    )
      .bind(a, b)
      .all<{ name: string; count: number; total: number }>(),
    env.DB.prepare('SELECT c.id, c.name, SUM(p.amount) AS total FROM payments p JOIN clients c ON c.id = p.client_id WHERE p.paid_at >= ? AND p.paid_at < ? GROUP BY c.id ORDER BY total DESC LIMIT 5')
      .bind(a, b)
      .all<{ id: string; name: string; total: number }>(),
    env.DB.prepare("SELECT SUM(status = 'completed') AS completed, SUM(status = 'no_show') AS no_shows FROM appointments WHERE starts_at >= ? AND starts_at < ?").bind(a, b).first<{ completed: number; no_shows: number }>(),
    env.DB.prepare('SELECT COALESCE(SUM(amount), 0) AS total FROM payments WHERE paid_at >= ? AND paid_at < ?').bind(pa, a).first<{ total: number }>(),
    env.DB.prepare('SELECT COALESCE(SUM(amount), 0) AS total FROM expenses WHERE spent_at >= ? AND spent_at < ?').bind(pa, a).first<{ total: number }>(),
    env.DB.prepare("SELECT COUNT(*) AS count, COALESCE(SUM(expected_total), 0) AS value FROM appointments WHERE complimentary = 1 AND status = 'completed' AND starts_at >= ? AND starts_at < ?")
      .bind(a, b)
      .first<{ count: number; value: number }>(),
    env.DB.prepare('SELECT * FROM other_income WHERE received_at >= ? AND received_at < ? ORDER BY received_at DESC').bind(a, b).all<Record<string, unknown>>(),
    env.DB.prepare('SELECT COALESCE(SUM(amount), 0) AS total FROM other_income WHERE received_at >= ? AND received_at < ?').bind(pa, a).first<{ total: number }>(),
  ])
  const otherTotal = other.results.reduce((s, r) => s + (r.amount as number), 0)

  const income = payments.results.reduce((s, p) => s + (p.amount as number), 0)
  const tips = payments.results.reduce((s, p) => s + (p.tip as number), 0)
  const spent = expenses.results.reduce((s, e) => s + (e.amount as number), 0)
  const byMethod: Record<string, number> = {}
  for (const p of payments.results) byMethod[p.method as string] = (byMethod[p.method as string] ?? 0) + (p.amount as number) + (p.tip as number)
  for (const o of other.results) byMethod[o.method as string] = (byMethod[o.method as string] ?? 0) + (o.amount as number)

  const data: MoneySummary = {
    from,
    to,
    income,
    tips,
    otherIncome: otherTotal,
    expenses: spent,
    profit: income + tips + otherTotal - spent,
    byMethod,
    topServices: services.results,
    topClients: top.results,
    completed: counts?.completed ?? 0,
    noShows: counts?.no_shows ?? 0,
    gifts: { count: gifts?.count ?? 0, value: gifts?.value ?? 0 },
    payments: payments.results.map(p => ({
      id: p.id as string,
      appointmentId: (p.appointment_id as string) ?? null,
      clientId: (p.client_id as string) ?? null,
      clientName: (p.client_name as string) ?? null,
      kind: p.kind as 'service',
      amount: p.amount as number,
      tip: p.tip as number,
      method: p.method as PaymentMethod,
      note: (p.note as string) ?? null,
      paidAt: p.paid_at as string,
    })),
    expenseList: expenses.results.map(e => ({ id: e.id as string, category: e.category as ExpenseCategory, description: (e.description as string) ?? null, amount: e.amount as number, spentAt: e.spent_at as string })),
    otherIncomeList: other.results.map(o => ({
      id: o.id as string,
      category: o.category as OtherIncomeCategory,
      description: (o.description as string) ?? null,
      amount: o.amount as number,
      method: o.method as PaymentMethod,
      receivedAt: o.received_at as string,
    })),
    previous: {
      income: (prevPay?.total ?? 0) + (prevOther?.total ?? 0),
      expenses: prevExp?.total ?? 0,
      profit: (prevPay?.total ?? 0) + (prevOther?.total ?? 0) - (prevExp?.total ?? 0),
    },
  }
  return json(data)
})

route('POST', 'expenses', async ({ request, env }) => {
  const b = await readBody<{ category: ExpenseCategory; description: string; amount: number; day: string }>(request)
  const amount = int(b.amount)
  if (!amount || amount <= 0) fail(400, 'Escribe el valor del gasto')
  if (!EXPENSE_CATEGORIES.includes(b.category as ExpenseCategory)) fail(400, 'Elige una categoría')
  const day = isValidDay(b.day) ? b.day : todayLocal()
  const id = uid()
  await env.DB.prepare('INSERT INTO expenses (id, category, description, amount, spent_at, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(id, b.category, str(b.description, 200), amount, toIso(day as string, 12 * 60), now())
    .run()
  return json({ id })
})

const OTHER_INCOME_CATEGORIES: OtherIncomeCategory[] = ['external_work', 'product_sale', 'class', 'other']

/** Money from outside her appointments (e.g. a day's work in another place). */
route('POST', 'other-income', async ({ request, env }) => {
  const b = await readBody<{ category: OtherIncomeCategory; description: string; amount: number; method: PaymentMethod; day: string }>(request)
  const amount = int(b.amount)
  if (!amount || amount <= 0 || amount > 100_000_000) fail(400, 'Escribe cuánto recibiste')
  if (!OTHER_INCOME_CATEGORIES.includes(b.category as OtherIncomeCategory)) fail(400, 'Elige de dónde viene el ingreso')
  if (!METHODS.includes(b.method as PaymentMethod)) fail(400, 'Elige cómo te pagaron')
  const day = isValidDay(b.day) ? b.day : todayLocal()
  const id = uid()
  await env.DB.prepare('INSERT INTO other_income (id, category, description, amount, method, received_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(id, b.category, str(b.description, 300), amount, b.method, toIso(day as string, 12 * 60), now())
    .run()
  return json({ id })
})

route('DELETE', 'other-income/([\\w-]+)', async ({ env, params }) => {
  await env.DB.prepare('DELETE FROM other_income WHERE id = ?').bind(params[0]).run()
  return json({ ok: true })
})

route('DELETE', 'expenses/([\\w-]+)', async ({ env, params }) => {
  await env.DB.prepare('DELETE FROM expenses WHERE id = ?').bind(params[0]).run()
  return json({ ok: true })
})

route('DELETE', 'payments/([\\w-]+)', async ({ env, params }) => {
  // Undo a payment typed by mistake. If it was the checkout of an appointment, the appointment goes back to "arrived".
  const p = await env.DB.prepare('SELECT appointment_id, kind FROM payments WHERE id = ?').bind(params[0]).first<{ appointment_id: string | null; kind: string }>()
  if (!p) fail(404, 'Pago no encontrado')
  const stmts = [env.DB.prepare('DELETE FROM payments WHERE id = ?').bind(params[0])]
  if (p!.appointment_id && p!.kind === 'service')
    stmts.push(
      env.DB.prepare(
        "UPDATE appointments SET status = 'arrived', completed_at = NULL WHERE id = ? AND status = 'completed' AND NOT EXISTS (SELECT 1 FROM payments WHERE appointment_id = ? AND kind = 'service' AND id != ?)",
      ).bind(p!.appointment_id, p!.appointment_id, params[0]),
    )
  if (p!.appointment_id && p!.kind === 'deposit') stmts.push(env.DB.prepare("UPDATE appointments SET deposit_status = 'pending' WHERE id = ?").bind(p!.appointment_id))
  await env.DB.batch(stmts)
  return json({ ok: true })
})


// ---------------------------------------------------------------- photos

export const toGalleryItem = (r: Record<string, unknown>): GalleryItem => ({
  id: r.id as string,
  key: r.r2_key as string,
  caption: (r.caption as string) ?? null,
  serviceId: (r.service_id as string) ?? null,
  visible: !!r.visible,
  sort: r.sort as number,
})

const toAppointmentPhoto = (r: Record<string, unknown>): AppointmentPhoto => ({
  id: r.id as string,
  appointmentId: r.appointment_id as string,
  key: r.r2_key as string,
  kind: (r.kind as AppointmentPhoto['kind']) ?? 'result',
  createdAt: r.created_at as string,
})

/** Deletes the stored file only when no gallery item or appointment photo still points to it. */
async function deleteIfUnused(env: Env, key: string) {
  const used = await env.DB.prepare('SELECT (SELECT COUNT(*) FROM gallery WHERE r2_key = ?) + (SELECT COUNT(*) FROM appointment_photos WHERE r2_key = ?) AS n').bind(key, key).first<{ n: number }>()
  if (!used?.n) await deleteMedia(env, key)
}

/** Generic image upload (QR codes). Returns the storage key; the caller saves it in settings. */
route('POST', 'media', async ({ request, env }) => {
  const { key } = await storeUpload(request, env)
  return json({ key })
})

route('GET', 'gallery', async ({ env }) => {
  const { results } = await env.DB.prepare('SELECT * FROM gallery ORDER BY sort, created_at').all<Record<string, unknown>>()
  return json(results.map(toGalleryItem))
})

route('POST', 'gallery', async ({ request, env, url }) => {
  // Optional ?serviceId= links the new photo to a service (uploaded from the service screen).
  const sid = url.searchParams.get('serviceId')
  if (sid && !(await env.DB.prepare('SELECT 1 FROM services WHERE id = ?').bind(sid).first())) fail(400, 'Servicio no encontrado')
  const { key, bytes } = await storeUpload(request, env)
  const id = uid()
  const top = await env.DB.prepare('SELECT COALESCE(MIN(sort), 1) - 1 AS s FROM gallery').first<{ s: number }>()
  await env.DB.prepare('INSERT INTO gallery (id, r2_key, service_id, sort, visible, bytes, created_at) VALUES (?, ?, ?, ?, 1, ?, ?)').bind(id, key, sid, top?.s ?? 0, bytes, now()).run()
  return json({ id, key })
})

route('PATCH', 'gallery/([\\w-]+)', async ({ request, env, params }) => {
  const b = await readBody<{ caption: string | null; serviceId: string | null; visible: boolean }>(request)
  const sets: string[] = []
  const vals: unknown[] = []
  if ('caption' in b) sets.push('caption = ?'), vals.push(str(b.caption, 160))
  if ('serviceId' in b) {
    const sid = b.serviceId ? str(b.serviceId, 60) : null
    if (sid && !(await env.DB.prepare('SELECT 1 FROM services WHERE id = ?').bind(sid).first())) fail(400, 'Servicio no encontrado')
    sets.push('service_id = ?'), vals.push(sid)
  }
  if ('visible' in b) sets.push('visible = ?'), vals.push(b.visible ? 1 : 0)
  if (sets.length) await env.DB.prepare(`UPDATE gallery SET ${sets.join(', ')} WHERE id = ?`).bind(...vals, params[0]).run()
  return json({ ok: true })
})

route('POST', 'gallery/order', async ({ request, env }) => {
  const b = await readBody<{ ids: string[] }>(request)
  const ids = Array.isArray(b.ids) ? b.ids.filter(i => typeof i === 'string').slice(0, 500) : fail(400, 'Orden no válido')
  await env.DB.batch(ids.map((id, i) => env.DB.prepare('UPDATE gallery SET sort = ? WHERE id = ?').bind(i + 1, id)))
  return json({ ok: true })
})

route('DELETE', 'gallery/([\\w-]+)', async ({ env, params }) => {
  const row = await env.DB.prepare('SELECT r2_key FROM gallery WHERE id = ?').bind(params[0]).first<{ r2_key: string }>()
  if (!row) fail(404, 'Foto no encontrada')
  await env.DB.prepare('DELETE FROM gallery WHERE id = ?').bind(params[0]).run()
  await deleteIfUnused(env, row!.r2_key)
  return json({ ok: true })
})

route('GET', 'appointments/([\\w-]+)/photos', async ({ env, params }) => {
  const { results } = await env.DB.prepare('SELECT * FROM appointment_photos WHERE appointment_id = ? ORDER BY created_at').bind(params[0]).all<Record<string, unknown>>()
  return json(results.map(toAppointmentPhoto))
})

/** ?kind=reference for designs the client sent; results otherwise. Up to 10 of each per appointment. */
route('POST', 'appointments/([\\w-]+)/photos', async ({ request, env, params, url }) => {
  const kind = url.searchParams.get('kind') === 'reference' ? 'reference' : 'result'
  const a = await env.DB.prepare('SELECT client_id FROM appointments WHERE id = ?').bind(params[0]).first<{ client_id: string }>()
  if (!a) fail(404, 'Cita no encontrada')
  const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM appointment_photos WHERE appointment_id = ? AND kind = ?').bind(params[0], kind).first<{ n: number }>()
  if ((count?.n ?? 0) >= 10) fail(400, kind === 'reference' ? 'Máximo 10 fotos de referencia por cita' : 'Máximo 10 fotos por cita')
  const { key, bytes } = await storeUpload(request, env)
  const id = uid()
  await env.DB.prepare('INSERT INTO appointment_photos (id, appointment_id, client_id, r2_key, bytes, kind, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id, params[0], a!.client_id, key, bytes, kind, now()).run()
  return json({ id, key })
})

route('DELETE', 'appointment-photos/([\\w-]+)', async ({ env, params }) => {
  const row = await env.DB.prepare('SELECT r2_key FROM appointment_photos WHERE id = ?').bind(params[0]).first<{ r2_key: string }>()
  if (!row) fail(404, 'Foto no encontrada')
  await env.DB.prepare('DELETE FROM appointment_photos WHERE id = ?').bind(params[0]).run()
  await deleteIfUnused(env, row!.r2_key)
  return json({ ok: true })
})

/** Shares a result photo in the public gallery (same stored file, no copy). */
route('POST', 'appointment-photos/([\\w-]+)/to-gallery', async ({ env, params }) => {
  const row = await env.DB.prepare(
    `SELECT ap.r2_key, (SELECT aps.service_id FROM appointment_services aps WHERE aps.appointment_id = ap.appointment_id AND aps.kind = 'service' ORDER BY aps.sort LIMIT 1) AS service_id
     FROM appointment_photos ap WHERE ap.id = ? AND ap.kind = 'result'`,
  )
    .bind(params[0])
    .first<{ r2_key: string; service_id: string | null }>()
  // Reference photos are other people's designs: they never go to her public gallery.
  if (!row) fail(404, 'Foto no encontrada')
  if (await env.DB.prepare('SELECT 1 FROM gallery WHERE r2_key = ?').bind(row!.r2_key).first()) fail(409, 'Esta foto ya está en tu galería')
  const top = await env.DB.prepare('SELECT COALESCE(MIN(sort), 1) - 1 AS s FROM gallery').first<{ s: number }>()
  await env.DB.prepare('INSERT INTO gallery (id, r2_key, service_id, sort, visible, created_at) VALUES (?, ?, ?, ?, 1, ?)').bind(uid(), row!.r2_key, row!.service_id, top?.s ?? 0, now()).run()
  return json({ ok: true })
})

// ---------------------------------------------------------------- visits & storage

route('GET', 'visits', async ({ env, url }) => {
  const days = Number(url.searchParams.get('days'))
  return visitsSummary(env, [1, 7, 30, 90].includes(days) ? days : 7)
})
route('GET', 'storage', async ({ env }) => storageSummary(env))
route('POST', 'storage/cleanup', async ({ request, env }) => cleanup(request, env))

// ---------------------------------------------------------------- backup

route('GET', 'backup', async ({ env }) => {
  const tables = ['settings', 'working_hours', 'time_off', 'holiday_overrides', 'service_categories', 'services', 'gallery', 'clients', 'appointments', 'appointment_services', 'appointment_photos', 'payments', 'expenses', 'other_income', 'supplies', 'supply_movements', 'waitlist', 'message_log']
  const out: Record<string, unknown[]> = {}
  for (const t of tables) out[t] = (await env.DB.prepare(`SELECT * FROM ${t}`).all()).results
  return new Response(JSON.stringify({ exportedAt: now(), ...out }, null, 1), {
    headers: { 'content-type': 'application/json; charset=utf-8', 'content-disposition': `attachment; filename="tatiana-arias-backup-${todayLocal()}.json"`, 'cache-control': 'no-store' },
  })
})

/** Routes under /api/admin/* (the caller already checked the session and Origin). */
export async function adminRoute(request: Request, env: Env, owner: Owner, path: string): Promise<Response> {
  const url = new URL(request.url)
  for (const [method, re, handler] of routes) {
    if (method !== request.method) continue
    const m = re.exec(path)
    if (m) return handler({ request, env, owner, params: m.slice(1), url })
  }
  return fail(404, 'Ruta no encontrada')
}

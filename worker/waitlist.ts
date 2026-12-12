import { formatShortDate } from '../shared/format'
import { normalizePhone } from '../shared/phone'
import { addDays, isValidDay, todayLocal } from '../shared/time'
import type { WaitlistEntry, WaitlistStatus } from '../shared/types'
import { loadScheduleContext, resolveServices, slotsForDays } from './data'
import type { Env } from './env'
import { json } from './http'
import { fail, now, readBody, str, uid } from './lib'
import { sendPush } from './push'

/*
 * Waitlist: someone wants a day that is full. When a space opens on that day (a cancellation),
 * Tatiana sees it in "Hoy" and gets a notification; she writes to the person by WhatsApp from the app.
 */

const DEFAULT_DURATION = 60

/** Active entries from today on, each with whether her day has free time again. */
export async function loadWaitlist(env: Env): Promise<WaitlistEntry[]> {
  const { results } = await env.DB.prepare(
    `SELECT w.*, (SELECT id FROM clients c WHERE c.phone = w.phone) AS client_id
     FROM waitlist w WHERE w.day >= ? AND w.status IN ('waiting','notified') ORDER BY w.day, w.created_at`,
  )
    .bind(todayLocal())
    .all<Record<string, unknown>>()
  if (!results.length) return []
  const { results: services } = await env.DB.prepare('SELECT id, name, duration_min FROM services').all<{ id: string; name: string; duration_min: number }>()
  const byId = new Map(services.map(s => [s.id, s]))
  const ctx = await loadScheduleContext(env.DB)

  const entries = results.map(r => {
    const ids = (JSON.parse((r.service_ids as string) || '[]') as string[]).filter(id => byId.has(id))
    const duration = ids.reduce((n, id) => n + (byId.get(id)?.duration_min ?? 0), 0) || DEFAULT_DURATION
    return { r, ids, duration }
  })
  // One availability lookup per (day, duration) pair.
  const free = new Map<string, boolean>()
  for (const { r, duration } of entries) {
    const key = `${r.day}|${duration}`
    if (free.has(key)) continue
    const slots = await slotsForDays(env.DB, ctx, [r.day as string], duration)
    free.set(key, (slots[r.day as string]?.length ?? 0) > 0)
  }
  return entries.map(({ r, ids, duration }) => ({
    id: r.id as string,
    name: r.name as string,
    phone: r.phone as string,
    day: r.day as string,
    serviceIds: ids,
    services: ids.map(id => byId.get(id)!.name),
    note: (r.note as string) ?? null,
    status: r.status as WaitlistStatus,
    createdAt: r.created_at as string,
    hasSpace: free.get(`${r.day}|${duration}`) ?? false,
    clientId: (r.client_id as string) ?? null,
  }))
}

/** Adds (or updates) an entry; one per phone and day. Returns the id. */
async function upsertEntry(env: Env, b: { name?: unknown; phone?: unknown; day?: unknown; serviceIds?: unknown; note?: unknown }, opts: { online: boolean }) {
  const name = str(b.name, 80)
  const phone = normalizePhone(String(b.phone ?? ''))
  const day = String(b.day ?? '')
  if (!name || name.length < 2) fail(400, 'Escribe el nombre')
  if (!phone) fail(400, 'Escribe un número de WhatsApp válido (10 dígitos)')
  if (!isValidDay(day) || day < todayLocal()) fail(400, 'Elige un día que no haya pasado')
  const services = Array.isArray(b.serviceIds) && b.serviceIds.length ? await resolveServices(env.DB, b.serviceIds, { onlineOnly: opts.online }) : []
  const ids = services.map(s => s.id)
  const note = str(b.note, 300)

  if (opts.online) {
    // Only for days she works that are already full (the page offers it only for those).
    const ctx = await loadScheduleContext(env.DB)
    if (day > addDays(todayLocal(), ctx.settings.booking.maxDaysAhead)) fail(400, 'Ese día todavía no está abierto para reservas')
    const duration = services.reduce((n, s) => n + s.durationMin, 0) || DEFAULT_DURATION
    const [free, open] = await Promise.all([slotsForDays(env.DB, ctx, [day], duration), slotsForDays(env.DB, ctx, [day], duration, { ignoreAppointments: true })])
    if (!open[day]?.length) fail(400, 'Ese día Tatiana no atiende. Elige otro.')
    if (free[day]?.length) fail(409, 'Ese día todavía hay espacio: puedes reservarlo directamente.')
  }

  const existing = await env.DB.prepare("SELECT id FROM waitlist WHERE phone = ? AND day = ? AND status IN ('waiting','notified')").bind(phone, day).first<{ id: string }>()
  if (existing) {
    await env.DB.prepare('UPDATE waitlist SET name = ?, service_ids = ?, note = COALESCE(?, note) WHERE id = ?').bind(name, JSON.stringify(ids), note, existing.id).run()
    return { id: existing.id, created: false, name: name!, day }
  }
  if (opts.online) {
    const open = await env.DB.prepare("SELECT COUNT(*) AS n FROM waitlist WHERE phone = ? AND status IN ('waiting','notified') AND day >= ?").bind(phone, todayLocal()).first<{ n: number }>()
    if ((open?.n ?? 0) >= 3) fail(429, 'Ya estás en la lista de espera de varios días. Tatiana te escribe si se libera un espacio.')
  }
  const id = uid()
  await env.DB.prepare('INSERT INTO waitlist (id, name, phone, day, service_ids, note, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id, name, phone, day, JSON.stringify(ids), note, 'waiting', now())
    .run()
  return { id, created: true, name: name!, day }
}

/** Public: POST /api/public/waitlist */
export async function joinWaitlist(request: Request, env: Env, exec: ExecutionContext): Promise<Response> {
  const b = await readBody<{ name: string; phone: string; day: string; serviceIds: string[]; note: string; website: string }>(request)
  if (b.website) fail(400, 'Solicitud no válida') // honeypot
  const r = await upsertEntry(env, b, { online: true })
  if (r.created)
    exec.waitUntil(
      sendPush(env, { title: 'Lista de espera', body: `${r.name.split(' ')[0]} quiere el ${formatShortDate(`${r.day}T17:00:00.000Z`)} si se libera un espacio.`, url: '/app/mas/espera', tag: `waitlist-${r.id}` }, 'waitlist'),
    )
  return json({ ok: true })
}

/** After a cancellation: tell Tatiana if someone was waiting for that day. */
export async function notifyFreedDay(env: Env, day: string) {
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM waitlist WHERE day = ? AND status = 'waiting'").bind(day).first<{ n: number }>()
  if (!n?.n) return
  await sendPush(
    env,
    { title: 'Se liberó un espacio', body: `${n.n === 1 ? 'Una persona espera' : `${n.n} personas esperan`} un espacio el ${formatShortDate(`${day}T17:00:00.000Z`)}. Toca para avisarles.`, url: '/app/mas/espera', tag: `freed-${day}` },
    'waitlist',
  )
}

/** When someone books online, close her waitlist entry for that day. */
export async function markBooked(db: D1Database, phone: string, day: string) {
  await db.prepare("UPDATE waitlist SET status = 'booked' WHERE phone = ? AND day = ? AND status IN ('waiting','notified')").bind(phone, day).run()
}

/** Admin: /api/admin/waitlist[/id] */
export async function waitlistRoute(request: Request, env: Env, path: string): Promise<Response> {
  if (path === '' && request.method === 'GET') return json(await loadWaitlist(env))
  if (path === '' && request.method === 'POST') {
    const b = await readBody<Record<string, unknown>>(request)
    const r = await upsertEntry(env, b as never, { online: false })
    return json({ id: r.id })
  }
  const m = /^([\w-]+)$/.exec(path)
  if (m && request.method === 'PATCH') {
    const { status } = await readBody<{ status: WaitlistStatus }>(request)
    if (!['waiting', 'notified', 'booked', 'closed'].includes(status ?? '')) fail(400, 'Estado no válido')
    const res = await env.DB.prepare('UPDATE waitlist SET status = ? WHERE id = ?').bind(String(status), m[1]!).run()
    if (!res.meta.changes) fail(404, 'No encontrada')
    return json({ ok: true })
  }
  return fail(404, 'Ruta no encontrada')
}

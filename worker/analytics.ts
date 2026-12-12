import { addDays, localDay, todayLocal } from '../shared/time'
import type { StorageSummary, VisitsSummary } from '../shared/types'
import { getOwner } from './auth'
import type { Env } from './env'
import { json } from './http'
import { deleteMedia } from './media'
import { fail, now, readBody } from './lib'

/*
 * Private visit analytics for the public page. Free (D1) and respectful:
 * no cookies, no IP addresses stored, and the visitor code changes every day.
 * Tatiana's own visits (signed-in browser) are not counted.
 */

const EVENTS = ['page_view', 'section', 'booking_open', 'booking_services', 'booking_day', 'booking_time', 'booking_done', 'whatsapp', 'gallery_open', 'directions', 'waitlist_join']
const SOURCES = ['instagram', 'whatsapp', 'google', 'facebook', 'tiktok', 'direct', 'other']
const DEVICES = ['mobile', 'tablet', 'desktop']

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('')

async function dailySalt(db: D1Database): Promise<string> {
  // Random salt kept in the database (outside the editable settings). Mixed with the day, so codes reset daily.
  const row = await db.prepare("SELECT value FROM settings WHERE key = 'analyticsSalt'").first<{ value: string }>()
  if (row) return row.value
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)).buffer)
  await db.prepare("INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES ('analyticsSalt', ?, ?)").bind(salt, now()).run()
  return (await db.prepare("SELECT value FROM settings WHERE key = 'analyticsSalt'").first<{ value: string }>())!.value
}

/** POST /api/public/track — receives a small batch of events from the public page. */
export async function track(request: Request, env: Env): Promise<Response> {
  if (await getOwner(request, env)) return json({ ok: true, skipped: 'owner' })
  const b = await readBody<{ events: { event: string; detail?: string }[]; path: string; source: string; device: string }>(request)
  const events = (Array.isArray(b.events) ? b.events : []).filter(e => e && EVENTS.includes(e.event)).slice(0, 20)
  if (!events.length) return json({ ok: true })
  const day = todayLocal()
  const ip = request.headers.get('cf-connecting-ip') ?? 'local'
  const ua = (request.headers.get('user-agent') ?? '').slice(0, 300)
  const visitor = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${await dailySalt(env.DB)}|${day}|${ip}|${ua}`))).slice(0, 20)
  const cf = (request as Request & { cf?: { city?: string; region?: string; country?: string } }).cf
  const source = typeof b.source === 'string' && SOURCES.includes(b.source) ? b.source : 'other'
  const device = typeof b.device === 'string' && DEVICES.includes(b.device) ? b.device : 'mobile'
  const path = typeof b.path === 'string' ? b.path.slice(0, 60) : '/'
  const at = now()
  await env.DB.batch(
    events.map(e =>
      env.DB.prepare('INSERT INTO visits (at, day, visitor, event, path, detail, source, city, region, country, device) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(
        at,
        day,
        visitor,
        e.event,
        path,
        typeof e.detail === 'string' ? e.detail.slice(0, 120) : null,
        source,
        cf?.city ?? null,
        cf?.region ?? null,
        cf?.country ?? null,
        device,
      ),
    ),
  )
  // Keep the table small: from time to time, drop visits older than a year.
  if (Math.random() < 0.02) await env.DB.prepare('DELETE FROM visits WHERE day < ?').bind(addDays(day, -365)).run()
  return json({ ok: true })
}

/** GET /api/admin/visits?days=1|7|30|90 */
export async function visitsSummary(env: Env, days: number): Promise<Response> {
  const to = todayLocal()
  const from = addDays(to, -(days - 1))
  const db = env.DB
  const uniq = (where: string, ...binds: unknown[]) =>
    db.prepare(`SELECT COUNT(*) AS n FROM (SELECT DISTINCT day, visitor FROM visits WHERE day BETWEEN ? AND ? AND ${where})`).bind(from, to, ...binds).first<{ n: number }>()
  const group = (col: string, where = "event = 'page_view'") =>
    db
      .prepare(`SELECT COALESCE(${col}, 'Desconocido') AS label, COUNT(*) AS n FROM (SELECT DISTINCT day, visitor, ${col} FROM visits WHERE day BETWEEN ? AND ? AND ${where}) GROUP BY label ORDER BY n DESC LIMIT 8`)
      .bind(from, to)
      .all<{ label: string; n: number }>()

  const [visitors, views, byDay, sources, cities, devices, sections, opened, services, dayStep, timeStep, booked, whatsapp, picked, directions] = await Promise.all([
    uniq("event = 'page_view'"),
    db.prepare("SELECT COUNT(*) AS n FROM visits WHERE day BETWEEN ? AND ? AND event = 'page_view'").bind(from, to).first<{ n: number }>(),
    db.prepare("SELECT day, COUNT(DISTINCT visitor) AS n FROM visits WHERE day BETWEEN ? AND ? AND event = 'page_view' GROUP BY day ORDER BY day").bind(from, to).all<{ day: string; n: number }>(),
    group('source'),
    group('city'),
    group('device'),
    group('detail', "event = 'section'"),
    uniq("event = 'booking_open'"),
    uniq("event = 'booking_services'"),
    uniq("event = 'booking_day'"),
    uniq("event = 'booking_time'"),
    uniq("event = 'booking_done'"),
    uniq("event = 'whatsapp'"),
    db
      .prepare(
        "SELECT s.name AS label, COUNT(*) AS n FROM visits v JOIN json_each('[\"' || REPLACE(v.detail, ',', '\",\"') || '\"]') j JOIN services s ON s.id = j.value WHERE v.day BETWEEN ? AND ? AND v.event = 'booking_services' GROUP BY s.name ORDER BY n DESC LIMIT 6",
      )
      .bind(from, to)
      .all<{ label: string; n: number }>(),
    uniq("event = 'directions'"),
  ])
  const fill: { day: string; n: number }[] = []
  for (let d = from; d <= to; d = addDays(d, 1)) fill.push({ day: d, n: byDay.results.find(r => r.day === d)?.n ?? 0 })
  const data: VisitsSummary = {
    from,
    to,
    visitors: visitors?.n ?? 0,
    pageViews: views?.n ?? 0,
    byDay: fill,
    sources: sources.results,
    cities: cities.results,
    devices: devices.results,
    sections: sections.results,
    servicesPicked: picked.results,
    funnel: [
      { step: 'Entraron a la página', n: visitors?.n ?? 0 },
      { step: 'Abrieron “Reservar”', n: opened?.n ?? 0 },
      { step: 'Eligieron servicio', n: services?.n ?? 0 },
      { step: 'Eligieron día', n: dayStep?.n ?? 0 },
      { step: 'Eligieron hora', n: timeStep?.n ?? 0 },
      { step: 'Reservaron', n: booked?.n ?? 0 },
    ],
    whatsappClicks: whatsapp?.n ?? 0,
    directionsClicks: directions?.n ?? 0,
  }
  return json(data)
}

// ---------------------------------------------------------------- storage

/** Free-tier limits of the Cloudflare account (Workers Free plan). */
const DB_LIMIT = 500 * 1024 * 1024 // D1: 500 MB per database
const MEDIA_LIMIT = 1024 * 1024 * 1024 // KV: 1 GB (R2 would be 10 GB)

export async function storageSummary(env: Env): Promise<Response> {
  const db = env.DB
  const probe = await db.prepare('SELECT 1').run()
  const dbBytes = (probe.meta as { size_after?: number }).size_after ?? 0
  const count = (t: string) => db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).first<{ n: number }>()
  const [media, clients, appointments, payments, visits, gallery, apPhotos, messages, oldestVisit] = await Promise.all([
    db
      .prepare(
        "SELECT COALESCE(SUM(b), 0) AS bytes, COUNT(*) AS n FROM (SELECT r2_key, MAX(COALESCE(bytes, 0)) AS b FROM (SELECT r2_key, bytes FROM gallery UNION ALL SELECT r2_key, bytes FROM appointment_photos) WHERE r2_key NOT LIKE 'static/%' GROUP BY r2_key)",
      )
      .first<{ bytes: number; n: number }>(),
    count('clients'),
    count('appointments'),
    count('payments'),
    count('visits'),
    count('gallery'),
    count('appointment_photos'),
    count('message_log'),
    db.prepare('SELECT MIN(day) AS d FROM visits').first<{ d: string | null }>(),
  ])
  const data: StorageSummary = {
    database: { bytes: dbBytes, limit: DB_LIMIT },
    photos: { bytes: media?.bytes ?? 0, limit: env.MEDIA_R2 ? 10 * MEDIA_LIMIT : MEDIA_LIMIT, files: media?.n ?? 0 },
    counts: {
      clients: clients?.n ?? 0,
      appointments: appointments?.n ?? 0,
      payments: payments?.n ?? 0,
      visits: visits?.n ?? 0,
      galleryPhotos: gallery?.n ?? 0,
      appointmentPhotos: apPhotos?.n ?? 0,
      messages: messages?.n ?? 0,
    },
    oldestVisit: oldestVisit?.d ?? null,
  }
  return json(data)
}

/** POST /api/admin/storage/cleanup — frees space. Clients, appointments and money are never deleted here (they are her history). */
export async function cleanup(request: Request, env: Env): Promise<Response> {
  const b = await readBody<{ target: 'visits' | 'messages' | 'appointmentPhotos'; olderThanDays: number }>(request)
  const daysOld = Number(b.olderThanDays)
  if (!Number.isInteger(daysOld) || daysOld < 30 || daysOld > 3650) fail(400, 'Elige un periodo válido')
  const cutDay = addDays(todayLocal(), -daysOld)
  const cutIso = new Date(Date.now() - daysOld * 864e5).toISOString()
  let removed = 0
  if (b.target === 'visits') {
    removed = (await env.DB.prepare('DELETE FROM visits WHERE day < ?').bind(cutDay).run()).meta.changes ?? 0
  } else if (b.target === 'messages') {
    removed = (await env.DB.prepare('DELETE FROM message_log WHERE sent_at < ?').bind(cutIso).run()).meta.changes ?? 0
  } else if (b.target === 'appointmentPhotos') {
    // Result photos older than the cut. Files still shown in the gallery are kept.
    const { results } = await env.DB.prepare('SELECT id, r2_key FROM appointment_photos WHERE created_at < ?').bind(cutIso).all<{ id: string; r2_key: string }>()
    for (const r of results) {
      await env.DB.prepare('DELETE FROM appointment_photos WHERE id = ?').bind(r.id).run()
      const inGallery = await env.DB.prepare('SELECT 1 FROM gallery WHERE r2_key = ?').bind(r.r2_key).first()
      if (!inGallery) await deleteMedia(env, r.r2_key)
      removed++
    }
  } else fail(400, 'Acción no válida')
  return json({ removed, before: localDay(cutIso) })
}

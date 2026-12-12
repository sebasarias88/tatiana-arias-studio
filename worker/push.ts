import { formatShortDate, formatTime } from '../shared/format'
import { addDays, toIso, todayLocal } from '../shared/time'
import type { NotificationSettings } from '../shared/types'
import { loadSettings } from './data'
import type { Env } from './env'
import { json } from './http'
import { fail, loadAppointments, now, readBody, str, uid } from './lib'
import { buildPushRequest } from './webpush'

/*
 * Web Push to Tatiana's installed app (free, no third-party service).
 * The browser's push service (Apple for iPhone) delivers it with the normal notification sound.
 * Keys: VAPID_PUBLIC_KEY (public var) + VAPID_PRIVATE_KEY (secret), created by `pnpm setup:push`.
 */

export interface PushMessage {
  title: string
  body: string
  url?: string
  tag?: string
  /** Number shown on the app icon (pending reservations). */
  badge?: number
}

export const pushConfigured = (env: Env) => !!(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY)

async function pendingCount(db: D1Database) {
  return (await db.prepare("SELECT COUNT(*) AS n FROM appointments WHERE status = 'pending' AND ends_at > ?").bind(now()).first<{ n: number }>())?.n ?? 0
}

/** Sends to every device where she enabled notifications. Dead subscriptions are removed. */
export async function sendPush(env: Env, msg: PushMessage, kind?: keyof NotificationSettings): Promise<number> {
  if (!pushConfigured(env)) return 0
  if (kind) {
    const settings = await loadSettings(env.DB)
    if (!settings.notifications[kind]) return 0
  }
  const { results } = await env.DB.prepare('SELECT id, endpoint, p256dh, auth FROM push_subscriptions').all<{ id: string; endpoint: string; p256dh: string; auth: string }>()
  if (!results.length) return 0
  const owner = await env.DB.prepare('SELECT email FROM owner LIMIT 1').first<{ email: string }>()
  const badge = msg.badge ?? (await pendingCount(env.DB))
  const privateJWK = JSON.parse(env.VAPID_PRIVATE_KEY!) as JsonWebKey
  let sent = 0
  await Promise.all(
    results.map(async sub => {
      try {
        const req = await buildPushRequest({
          privateJwk: privateJWK,
          subscription: sub,
          payload: { title: msg.title, body: msg.body, url: msg.url ?? '/app', tag: msg.tag ?? null, badge },
          subject: `mailto:${owner?.email ?? 'admin@example.com'}`,
          ttl: 6 * 3600,
          urgency: 'high',
        })
        const res = await fetch(req.endpoint, { method: 'POST', headers: req.headers, body: req.body })
        if (res.status === 404 || res.status === 410) await env.DB.prepare('DELETE FROM push_subscriptions WHERE id = ?').bind(sub.id).run()
        else if (res.ok) sent++
        else console.warn('Push rejected', res.status, await res.text().catch(() => ''))
      } catch (e) {
        console.error('Push failed', e)
      }
    }),
  )
  return sent
}

// ---------------------------------------------------------------- admin routes

export async function pushRoute(request: Request, env: Env, path: string): Promise<Response> {
  if (path === 'key' && request.method === 'GET') return json({ publicKey: env.VAPID_PUBLIC_KEY ?? null, configured: pushConfigured(env) })

  if (path === 'subscribe' && request.method === 'POST') {
    const b = await readBody<{ endpoint: string; keys: { p256dh: string; auth: string }; device: string }>(request)
    const endpoint = str(b.endpoint, 1000)
    if (!endpoint || !/^https:\/\//.test(endpoint) || !b.keys?.p256dh || !b.keys?.auth) fail(400, 'Suscripción no válida')
    await env.DB.prepare(
      'INSERT INTO push_subscriptions (id, endpoint, p256dh, auth, device, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth, device = excluded.device',
    )
      .bind(uid(), endpoint, String(b.keys!.p256dh).slice(0, 200), String(b.keys!.auth).slice(0, 100), str(b.device, 120), now())
      .run()
    return json({ ok: true })
  }

  if (path === 'unsubscribe' && request.method === 'POST') {
    const b = await readBody<{ endpoint: string }>(request)
    await env.DB.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').bind(String(b.endpoint ?? '')).run()
    return json({ ok: true })
  }

  if (path === 'test' && request.method === 'POST') {
    if (!pushConfigured(env)) fail(503, 'Las notificaciones aún no están configuradas en el servidor (falta correr pnpm setup:push).')
    const sent = await sendPush(env, { title: 'Tatiana Arias 💅🏻', body: '¡Listo! Así te van a llegar los avisos de nuevas reservas.', tag: 'test' })
    if (!sent) fail(400, 'No hay ningún celular con notificaciones activas, o el aviso no se pudo entregar.')
    return json({ sent })
  }

  if (path === 'devices' && request.method === 'GET') {
    const { results } = await env.DB.prepare('SELECT endpoint, device, created_at FROM push_subscriptions ORDER BY created_at DESC').all()
    return json(results)
  }

  return fail(404, 'Ruta no encontrada')
}

// ---------------------------------------------------------------- scheduled (cron, UTC)

/**
 * One cron ("0 12,15,19,23 * * *" UTC) = 7 a. m., 10 a. m., 2 p. m. and 6 p. m. in Colombia.
 */
export async function scheduled(env: Env, cron: string, at: Date) {
  void cron
  const hourCo = (at.getUTCHours() + 24 - 5) % 24
  const day = todayLocal()
  if (hourCo === 7) {
    const list = (await loadAppointments(env.DB, "a.starts_at >= ? AND a.starts_at < ? AND a.status IN ('pending','confirmed')", [toIso(day, 0), toIso(addDays(day, 1), 0)]))
    const low = (await env.DB.prepare('SELECT name FROM supplies WHERE active = 1 AND min_stock > 0 AND stock <= min_stock ORDER BY name').all<{ name: string }>()).results.map(r => r.name)
    const lowText = low.length ? ` Se está acabando: ${low.slice(0, 3).join(', ')}${low.length > 3 ? '…' : ''}.` : ''
    if (list.length)
      await sendPush(
        env,
        { title: `Hoy tienes ${list.length} ${list.length === 1 ? 'cita' : 'citas'} ☀️`, body: `La primera: ${list[0].clientName.split(' ')[0]} a las ${formatTime(list[0].startsAt)}.${lowText}`, tag: 'morning' },
        'morningSummary',
      )
  }
  if (hourCo === 10 || hourCo === 14 || hourCo === 18) {
    const n = await pendingCount(env.DB)
    if (n) await sendPush(env, { title: `Tienes ${n} ${n === 1 ? 'reserva' : 'reservas'} por confirmar`, body: 'Ábrelas para confirmarlas y avisarle a cada clienta.', tag: 'pending' }, 'pendingReminder')
  }
  if (hourCo === 18) {
    const tomorrow = addDays(day, 1)
    const list = await loadAppointments(env.DB, "a.starts_at >= ? AND a.starts_at < ? AND a.status IN ('pending','confirmed')", [toIso(tomorrow, 0), toIso(addDays(tomorrow, 1), 0)])
    const missing = list.filter(a => !a.messages.includes('reminderDayBefore')).length
    if (list.length && missing)
      await sendPush(
        env,
        { title: `Mañana tienes ${list.length} ${list.length === 1 ? 'cita' : 'citas'}`, body: `Toca para enviar ${missing === 1 ? 'el recordatorio' : `los ${missing} recordatorios`} por WhatsApp (${formatShortDate(toIso(tomorrow, 12 * 60))}).`, tag: 'evening' },
        'eveningReminder',
      )
  }
}

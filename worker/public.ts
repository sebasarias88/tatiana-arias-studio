import { normalizePhone, searchKey } from '../shared/phone'
import { addDays, isValidDay, monthDays, todayLocal } from '../shared/time'
import type { PublicAppointment, PublicCatalog } from '../shared/types'
import { toGalleryItem } from './admin'
import { createAppointment, loadCatalog, loadHours, loadScheduleContext, loadSettings, resolveServices, slotsForDays, totalDuration } from './data'
import type { Env } from './env'
import { isSameOrigin, json } from './http'
import { sendPush } from './push'
import { joinWaitlist, markBooked, notifyFreedDay } from './waitlist'
import { localDay } from '../shared/time'
import { formatShortDate, formatTime } from '../shared/format'
import { fail, loadAppointments, now, readBody, str, uid } from './lib'

/*
 * Public API used by the booking page. It only exposes what a client needs:
 * active services, free times, and her own appointment through its secret token.
 * Never names, phones or appointments of other clients.
 */

const cacheable = (data: unknown, seconds: number) => json(data, { headers: { 'cache-control': `public, max-age=${seconds}` } })

async function verifyTurnstile(env: Env, tokenValue: unknown, ip: string | null): Promise<boolean> {
  if (!env.TURNSTILE_SECRET_KEY) return true // not configured yet (local / first deploy)
  if (typeof tokenValue !== 'string' || !tokenValue) return false
  const form = new FormData()
  form.append('secret', env.TURNSTILE_SECRET_KEY)
  form.append('response', tokenValue)
  if (ip) form.append('remoteip', ip)
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form })
  const out = (await res.json()) as { success: boolean }
  return out.success
}

function bookingWindow(maxDaysAhead: number) {
  const first = todayLocal()
  return { first, last: addDays(first, maxDaysAhead) }
}

async function publicAppointment(env: Env, tokenValue: string): Promise<PublicAppointment> {
  if (!/^[\w-]{10,40}$/.test(tokenValue)) fail(404, 'Cita no encontrada')
  const [a] = await loadAppointments(env.DB, 'a.public_token = ?', [tokenValue])
  if (!a) fail(404, 'Cita no encontrada')
  const settings = await loadSettings(env.DB)
  const hoursLeft = (new Date(a.startsAt).getTime() - Date.now()) / 3_600_000
  return {
    token: a.publicToken,
    status: a.status,
    startsAt: a.startsAt,
    endsAt: a.endsAt,
    clientName: a.clientName.split(' ')[0],
    services: a.services,
    expectedTotal: a.expectedTotal,
    complimentary: a.complimentary,
    depositRequired: a.depositRequired,
    depositAmount: a.depositAmount,
    depositStatus: a.depositStatus,
    canCancel: ['pending', 'confirmed'].includes(a.status) && hoursLeft >= settings.booking.clientCancelHours,
    business: settings.business,
    paymentInstructions: a.depositRequired ? settings.deposits.paymentInstructions : null,
    payments: settings.payments.accounts,
  }
}

/** Routes under /api/public/*. */
export async function publicRoute(request: Request, env: Env, path: string, exec: ExecutionContext): Promise<Response> {
  const url = new URL(request.url)
  const method = request.method
  if (method !== 'GET' && !isSameOrigin(request)) fail(403, 'Origen no permitido')

  if (path === 'catalog' && method === 'GET') {
    const [settings, catalog, hours, gallery] = await Promise.all([
      loadSettings(env.DB),
      loadCatalog(env.DB),
      loadHours(env.DB),
      env.DB.prepare('SELECT * FROM gallery WHERE visible = 1 ORDER BY sort, created_at LIMIT 60').all<Record<string, unknown>>(),
    ])
    const services = catalog.services.filter(s => s.active && s.bookableOnline)
    const usedCategories = new Set(services.map(s => s.categoryId))
    const data: PublicCatalog = {
      business: settings.business,
      booking: { maxDaysAhead: settings.booking.maxDaysAhead, clientCancelHours: settings.booking.clientCancelHours, minNoticeHours: settings.booking.minNoticeHours },
      policies: settings.policies.text,
      deposits: { enabled: settings.deposits.enabled || settings.deposits.seasons.length > 0, paymentInstructions: settings.deposits.paymentInstructions },
      payments: settings.payments.accounts,
      categories: catalog.categories.filter(c => c.active && usedCategories.has(c.id)),
      services,
      hours,
      gallery: gallery.results.map(toGalleryItem).map(g => ({ ...g, serviceId: g.serviceId && services.some(s => s.id === g.serviceId) ? g.serviceId : null })),
      turnstileSiteKey: env.TURNSTILE_SITE_KEY ?? null,
    }
    return cacheable(data, 60)
  }

  // Which days of a month have at least one free time for the chosen services.
  if (path === 'month' && method === 'GET') {
    const month = url.searchParams.get('month') ?? ''
    if (!/^\d{4}-\d{2}$/.test(month)) fail(400, 'Mes no válido')
    const services = await resolveServices(env.DB, (url.searchParams.get('services') ?? '').split(',').filter(Boolean), { onlineOnly: true })
    const ctx = await loadScheduleContext(env.DB)
    const { first, last } = bookingWindow(ctx.settings.booking.maxDaysAhead)
    const days = monthDays(month).filter(d => d >= first && d <= last)
    const duration = totalDuration(services)
    const [slots, open] = await Promise.all([slotsForDays(env.DB, ctx, days, duration), slotsForDays(env.DB, ctx, days, duration, { ignoreAppointments: true })])
    // "full": she works that day but it's booked up (waitlist is offered only for these).
    const full = days.filter(d => !slots[d]?.length && (open[d]?.length ?? 0) > 0)
    return json({ month, first, last, days: Object.fromEntries(Object.entries(slots).map(([d, s]) => [d, s.length])), full })
  }

  if (path === 'slots' && method === 'GET') {
    const day = url.searchParams.get('day')
    if (!isValidDay(day)) fail(400, 'Fecha no válida')
    const services = await resolveServices(env.DB, (url.searchParams.get('services') ?? '').split(',').filter(Boolean), { onlineOnly: true })
    const ctx = await loadScheduleContext(env.DB)
    const { first, last } = bookingWindow(ctx.settings.booking.maxDaysAhead)
    if (day! < first || day! > last) return json({ day, slots: [] })
    const slots = await slotsForDays(env.DB, ctx, [day!], totalDuration(services))
    return json({ day, slots: slots[day!] })
  }

  if (path === 'waitlist' && method === 'POST') return joinWaitlist(request, env, exec)

  if (path === 'book' && method === 'POST') {
    const b = await readBody<{ serviceIds: string[]; startsAt: string; name: string; phone: string; birthday: string; note: string; turnstileToken: string; website: string }>(request)
    if (b.website) fail(400, 'Solicitud no válida') // honeypot field, invisible to people
    if (!(await verifyTurnstile(env, b.turnstileToken, request.headers.get('cf-connecting-ip')))) fail(400, 'No pudimos verificar que eres una persona. Recarga la página e inténtalo de nuevo.')
    const name = str(b.name, 80)
    const phone = normalizePhone(String(b.phone ?? ''))
    if (!name || name.length < 2) fail(400, 'Escribe tu nombre')
    if (!phone) fail(400, 'Escribe un número de WhatsApp válido (10 dígitos)')
    const birthday = typeof b.birthday === 'string' && /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(b.birthday) ? b.birthday : null

    const ctx = await loadScheduleContext(env.DB)
    const services = await resolveServices(env.DB, b.serviceIds, { onlineOnly: true })

    // Find or create the client by phone. An existing client keeps the name Tatiana gave her.
    let created = false
    let client = await env.DB.prepare('SELECT id, deposit_rule, birthday FROM clients WHERE phone = ?').bind(phone).first<{ id: string; deposit_rule: string; birthday: string | null }>()
    if (client) {
      const pendingCount = await env.DB.prepare("SELECT COUNT(*) AS n FROM appointments WHERE client_id = ? AND status = 'pending' AND starts_at > ?").bind(client.id, now()).first<{ n: number }>()
      if ((pendingCount?.n ?? 0) >= ctx.settings.booking.maxPendingPerPhone) fail(429, 'Ya tienes citas esperando confirmación. Escríbele a Tatiana por WhatsApp si necesitas otra.')
      if (birthday && !client.birthday) await env.DB.prepare('UPDATE clients SET birthday = ?, updated_at = ? WHERE id = ?').bind(birthday, now(), client.id).run()
    } else {
      const id = uid()
      await env.DB.prepare("INSERT INTO clients (id, name, phone, birthday, source, search, created_at, updated_at) VALUES (?, ?, ?, ?, 'online', ?, ?, ?)")
        .bind(id, name, phone, birthday, searchKey(`${name} ${phone}`), now(), now())
        .run()
      client = { id, deposit_rule: 'inherit', birthday }
      created = true
    }

    let a
    try {
      a = await createAppointment(env.DB, ctx, {
        clientId: client.id,
        clientRule: client.deposit_rule as 'inherit',
        services,
        startsAt: String(b.startsAt),
        source: 'online',
        status: 'pending',
        clientNote: str(b.note, 500),
        internalNote: null,
      })
    } catch (e) {
      // Don't leave behind a client created only for a booking that failed (e.g. the slot was just taken).
      if (created) await env.DB.prepare('DELETE FROM clients WHERE id = ?').bind(client.id).run()
      throw e
    }
    exec.waitUntil(markBooked(env.DB, phone!, localDay(a.startsAt)))
    exec.waitUntil(
      sendPush(
        env,
        {
          title: 'Nueva reserva 💅🏻',
          body: `${a.clientName.split(' ')[0]} · ${a.services.map(x => x.name).join(' + ')} · ${formatShortDate(a.startsAt)}, ${formatTime(a.startsAt)}${a.depositRequired ? ' · con abono' : ''}`,
          url: '/app',
          tag: `booking-${a.id}`,
        },
        'newBooking',
      ),
    )
    return json(await publicAppointment(env, a.publicToken))
  }

  const m = /^appointments\/([\w-]+)(\/cancel)?$/.exec(path)
  if (m && method === 'GET' && !m[2]) return json(await publicAppointment(env, m[1]))
  if (m && method === 'POST' && m[2]) {
    const a = await publicAppointment(env, m[1])
    if (!a.canCancel) fail(400, 'Esta cita ya no se puede cancelar desde aquí. Escríbele a Tatiana por WhatsApp.')
    await env.DB.prepare("UPDATE appointments SET status = 'cancelled', cancelled_by = 'client', cancel_reason = 'Cancelada por la clienta', updated_at = ? WHERE public_token = ?").bind(now(), m[1]).run()
    const full = await env.DB.prepare('SELECT c.name FROM appointments a JOIN clients c ON c.id = a.client_id WHERE a.public_token = ?').bind(m[1]).first<{ name: string }>()
    exec.waitUntil(
      sendPush(env, { title: 'Una clienta canceló', body: `${full?.name ?? a.clientName} canceló su cita del ${formatShortDate(a.startsAt)}, ${formatTime(a.startsAt)}. El espacio quedó libre.`, tag: `cancel-${m[1]}` }, 'cancelled'),
    )
    exec.waitUntil(notifyFreedDay(env, localDay(a.startsAt)))
    return json(await publicAppointment(env, m[1]))
  }

  return fail(404, 'Ruta no encontrada')
}

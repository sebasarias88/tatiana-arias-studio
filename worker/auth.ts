import type { Owner } from '../shared/types'
import type { Env } from './env'
import { json } from './http'
import { fail, now, readBody, str, uid } from './lib'

/*
 * Single-owner login (only Tatiana). There is no public sign-up: the first visit to /app
 * creates the owner once, and the setup route refuses after that.
 * The session lives in an HttpOnly cookie (JavaScript cannot read it) for 30 days.
 */

const COOKIE = 'tae_session'
const SESSION_DAYS = 30
const MAX_FAILS = 8
const LOCK_MINUTES = 15

const enc = new TextEncoder()
const hex = (buf: ArrayBuffer | Uint8Array) => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('')
const fromHex = (h: string) => new Uint8Array(h.match(/.{2}/g)!.map(b => parseInt(b, 16)))

/** PBKDF2-SHA256 (the strongest key derivation Workers offer natively). Format: iterations$salt$hash. */
async function hashSecret(secret: string, iterations = 100_000): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  return `${iterations}$${hex(salt)}$${await derive(secret, salt, iterations)}`
}

async function derive(secret: string, salt: Uint8Array, iterations: number) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), 'PBKDF2', false, ['deriveBits'])
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256))
}

async function verifySecret(secret: string, stored: string | null): Promise<boolean> {
  if (!stored) return false
  const [it, salt, hash] = stored.split('$')
  const candidate = await derive(secret, fromHex(salt), Number(it))
  // Constant-time comparison.
  let diff = candidate.length ^ hash.length
  for (let i = 0; i < Math.min(candidate.length, hash.length); i++) diff |= candidate.charCodeAt(i) ^ hash.charCodeAt(i)
  return diff === 0
}

const sha256 = async (text: string) => hex(await crypto.subtle.digest('SHA-256', enc.encode(text)))

function readCookie(request: Request) {
  const raw = request.headers.get('cookie') ?? ''
  return raw
    .split(';')
    .map(p => p.trim().split('='))
    .find(([k]) => k === COOKIE)?.[1]
}

function sessionCookie(value: string, maxAge: number, request: Request) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : ''
  // Lax (not Strict) so opening the installed app from a notification or link keeps the session.
  return `${COOKIE}=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure}`
}

const validPassword = (p: unknown): p is string => typeof p === 'string' && p.length >= 8 && p.length <= 200
const validEmail = (e: unknown): e is string => typeof e === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)

export async function getOwner(request: Request, env: Env): Promise<Owner | null> {
  const t = readCookie(request)
  if (!t) return null
  const row = await env.DB.prepare('SELECT o.id, o.name, o.email, s.expires_at FROM sessions s JOIN owner o ON o.id = s.owner_id WHERE s.token_hash = ?')
    .bind(await sha256(t))
    .first<Owner & { expires_at: string }>()
  if (!row || row.expires_at < now()) return null
  return { id: row.id, name: row.name, email: row.email }
}

async function startSession(env: Env, request: Request, ownerId: string, owner: Owner) {
  const t = hex(crypto.getRandomValues(new Uint8Array(32)))
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString()
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now()),
    env.DB.prepare('INSERT INTO sessions (token_hash, owner_id, created_at, expires_at, user_agent) VALUES (?, ?, ?, ?, ?)')
      .bind(await sha256(t), ownerId, now(), expires, (request.headers.get('user-agent') ?? '').slice(0, 200)),
  ])
  return json({ owner }, { headers: { 'set-cookie': sessionCookie(t, SESSION_DAYS * 86400, request) } })
}

const ownerExists = async (db: D1Database) => !!(await db.prepare('SELECT 1 FROM owner LIMIT 1').first())

/** Routes under /api/auth/*. */
export async function authRoute(request: Request, env: Env, path: string): Promise<Response> {
  const db = env.DB

  if (path === 'status' && request.method === 'GET') {
    const owner = await getOwner(request, env)
    return json({ owner, setupNeeded: owner ? false : !(await ownerExists(db)) })
  }

  if (path === 'setup' && request.method === 'POST') {
    if (await ownerExists(db)) fail(409, 'La cuenta ya está creada. Inicia sesión.')
    const b = await readBody<{ name: string; email: string; password: string }>(request)
    const name = str(b.name, 80)
    if (!name || !validEmail(b.email) || !validPassword(b.password)) fail(400, 'Revisa los datos: nombre, correo y una contraseña de 8 o más caracteres.')
    const owner: Owner = { id: uid(), name: name!, email: (b.email as string).toLowerCase() }
    await db
      .prepare('INSERT INTO owner (id, name, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)')
      .bind(owner.id, owner.name, owner.email, await hashSecret(b.password as string), now())
      .run()
    return startSession(env, request, owner.id, owner)
  }

  if (path === 'login' && request.method === 'POST') {
    const ip = request.headers.get('cf-connecting-ip') ?? 'local'
    const attempt = await db.prepare('SELECT fails, locked_until FROM login_attempts WHERE ip = ?').bind(ip).first<{ fails: number; locked_until: string | null }>()
    if (attempt?.locked_until && attempt.locked_until > now()) fail(429, 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.')
    const b = await readBody<{ email: string; password: string }>(request)
    const row = validEmail(b.email)
      ? await db.prepare('SELECT id, name, email, password_hash FROM owner WHERE email = ?').bind(b.email.toLowerCase()).first<Owner & { password_hash: string }>()
      : null
    const ok = !!row && (await verifySecret(typeof b.password === 'string' ? b.password : '', row.password_hash))
    if (!ok) {
      const fails = (attempt?.fails ?? 0) + 1
      const lock = fails >= MAX_FAILS ? new Date(Date.now() + LOCK_MINUTES * 6e4).toISOString() : null
      await db
        .prepare('INSERT INTO login_attempts (ip, fails, locked_until) VALUES (?, ?, ?) ON CONFLICT (ip) DO UPDATE SET fails = excluded.fails, locked_until = excluded.locked_until')
        .bind(ip, lock ? 0 : fails, lock)
        .run()
      fail(401, 'Correo o contraseña incorrectos')
    }
    await db.prepare('DELETE FROM login_attempts WHERE ip = ?').bind(ip).run()
    return startSession(env, request, row!.id, { id: row!.id, name: row!.name, email: row!.email })
  }

  if (path === 'logout' && request.method === 'POST') {
    const t = readCookie(request)
    if (t) await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(t)).run()
    return json({ ok: true }, { headers: { 'set-cookie': sessionCookie('', 0, request) } })
  }

  if (path === 'password' && request.method === 'POST') {
    const owner = await getOwner(request, env)
    if (!owner) fail(401, 'Sesión cerrada')
    const b = await readBody<{ current: string; next: string }>(request)
    const row = await db.prepare('SELECT password_hash FROM owner WHERE id = ?').bind(owner!.id).first<{ password_hash: string }>()
    if (!(await verifySecret(typeof b.current === 'string' ? b.current : '', row?.password_hash ?? null))) fail(401, 'La contraseña actual no es correcta')
    if (!validPassword(b.next)) fail(400, 'La nueva contraseña debe tener 8 o más caracteres')
    // Changing the password closes every other session (e.g. a lost phone).
    const t = readCookie(request)!
    await db.batch([
      db.prepare('UPDATE owner SET password_hash = ? WHERE id = ?').bind(await hashSecret(b.next as string), owner!.id),
      db.prepare('DELETE FROM sessions WHERE owner_id = ? AND token_hash != ?').bind(owner!.id, await sha256(t)),
    ])
    return json({ ok: true })
  }

  return fail(404, 'Ruta no encontrada')
}

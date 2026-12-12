import type { Env } from './env'
import { fail, uid } from './lib'

/*
 * Photo storage. Workers KV by default (free, no card needed on the Cloudflare account).
 * If the account later enables R2, bind MEDIA_R2 and new photos go there; reads try both.
 * Each photo is stored twice: full (≤1600 px) and thumb (480 px), already optimized by the browser.
 */

const MAX_FULL = 1_500_000
const MAX_THUMB = 250_000
const TYPES = ['image/webp', 'image/jpeg']

export function mediaConfigured(env: Env) {
  return !!(env.MEDIA_R2 || env.MEDIA_KV)
}

async function put(env: Env, key: string, data: ArrayBuffer, type: string) {
  if (env.MEDIA_R2) await env.MEDIA_R2.put(key, data, { httpMetadata: { contentType: type, cacheControl: 'public, max-age=31536000, immutable' } })
  else if (env.MEDIA_KV) await env.MEDIA_KV.put(key, data, { metadata: { type } })
  else fail(503, 'El almacenamiento de fotos no está configurado')
}

export async function deleteMedia(env: Env, base: string) {
  if (base.startsWith('static/')) return
  for (const key of [base, `${base}/t`]) {
    if (env.MEDIA_R2) await env.MEDIA_R2.delete(key)
    if (env.MEDIA_KV) await env.MEDIA_KV.delete(key)
  }
}

/** Reads the multipart upload (fields "full" and "thumb"), validates it and stores both. Returns the base key. */
export async function storeUpload(request: Request, env: Env): Promise<{ key: string; bytes: number }> {
  const len = Number(request.headers.get('content-length') ?? 0)
  if (len > MAX_FULL + MAX_THUMB + 10_000) fail(413, 'La foto pesa demasiado')
  const form = await request.formData().catch(() => fail(400, 'Foto no válida'))
  const full = form.get('full')
  const thumb = form.get('thumb')
  if (!(full instanceof File) || !(thumb instanceof File)) fail(400, 'Foto no válida')
  const f = full as File
  const t = thumb as File
  if (!TYPES.includes(f.type) || !TYPES.includes(t.type)) fail(400, 'Formato de foto no permitido')
  if (f.size > MAX_FULL || t.size > MAX_THUMB) fail(413, 'La foto pesa demasiado')
  // Check the real bytes too (the browser-declared type can lie).
  const [fb, tb] = await Promise.all([f.arrayBuffer(), t.arrayBuffer()])
  if (!isImage(fb) || !isImage(tb)) fail(400, 'El archivo no es una imagen válida')
  const base = `u/${uid()}`
  await put(env, base, fb, f.type)
  await put(env, `${base}/t`, tb, t.type)
  return { key: base, bytes: fb.byteLength + tb.byteLength }
}

function isImage(buf: ArrayBuffer) {
  const b = new Uint8Array(buf.slice(0, 12))
  const jpeg = b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff
  const webp = String.fromCharCode(...b.slice(0, 4)) === 'RIFF' && String.fromCharCode(...b.slice(8, 12)) === 'WEBP'
  return jpeg || webp
}

/** GET /media/u/<uuid>[/t]: public, cached at the edge for a year (keys never change). */
export async function serveMedia(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const key = new URL(request.url).pathname.slice('/media/'.length)
  if (!/^u\/[0-9a-f-]{36}(\/t)?$/.test(key)) return new Response('No encontrado', { status: 404 })
  const cache = caches.default
  const hit = await cache.match(request)
  if (hit) return hit
  let body: ArrayBuffer | null = null
  let type = 'image/webp'
  if (env.MEDIA_R2) {
    const obj = await env.MEDIA_R2.get(key)
    if (obj) {
      body = await obj.arrayBuffer()
      type = obj.httpMetadata?.contentType ?? type
    }
  }
  if (!body && env.MEDIA_KV) {
    const { value, metadata } = await env.MEDIA_KV.getWithMetadata<{ type: string }>(key, 'arrayBuffer')
    if (value) {
      body = value
      type = metadata?.type ?? type
    }
  }
  if (!body) return new Response('No encontrado', { status: 404 })
  const res = new Response(body, { headers: { 'content-type': type, 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' } })
  ctx.waitUntil(cache.put(request, res.clone()))
  return res
}

export const newPhotoId = uid

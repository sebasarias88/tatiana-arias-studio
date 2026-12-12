import { adminRoute } from './admin'
import { authRoute, getOwner } from './auth'
import type { Env } from './env'
import { errorResponse, isSameOrigin, json } from './http'
import { HttpError } from './lib'
import { track } from './analytics'
import { serveMedia } from './media'
import { publicRoute } from './public'

/**
 * API Worker. Only /api/* reaches this code (see `run_worker_first` in wrangler.jsonc);
 * the React app is served as free static assets.
 */
export default {
  async fetch(request, env, ctx): Promise<Response> {
    const { pathname } = new URL(request.url)
    try {
      if (pathname === '/api/health') {
        const db = await env.DB.prepare('SELECT COUNT(*) AS services FROM services').first<{ services: number }>()
        return json({ ok: true, time: new Date().toISOString(), services: db?.services ?? 0 })
      }
      if (pathname.startsWith('/media/')) return await serveMedia(request, env, ctx)
      // Analytics beacon: no Origin check (sendBeacon may omit it); the payload is strictly validated instead.
      if (pathname === '/api/public/track' && request.method === 'POST') return await track(request, env)
      if (pathname.startsWith('/api/public/')) return await publicRoute(request, env, pathname.slice('/api/public/'.length))
      if (pathname.startsWith('/api/auth/')) {
        if (request.method !== 'GET' && !isSameOrigin(request)) return errorResponse(403, 'Origen no permitido')
        return await authRoute(request, env, pathname.slice('/api/auth/'.length))
      }
      if (pathname.startsWith('/api/admin/')) {
        // Every admin call needs Tatiana's session; writes must also come from this same site.
        if (request.method !== 'GET' && !isSameOrigin(request)) return errorResponse(403, 'Origen no permitido')
        const owner = await getOwner(request, env)
        if (!owner) return errorResponse(401, 'Sesión cerrada')
        return await adminRoute(request, env, owner, pathname.slice('/api/admin/'.length))
      }
      return errorResponse(404, 'Ruta no encontrada')
    } catch (error) {
      if (error instanceof HttpError) return errorResponse(error.status, error.message)
      console.error('Unhandled API error', error)
      return errorResponse(500, 'Algo salió mal. Inténtalo de nuevo.')
    }
  },
} satisfies ExportedHandler<Env>

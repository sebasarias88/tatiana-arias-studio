/*
 * Service worker. Bump VERSION on every change.
 * - Pages: network first, saved copy when offline, /offline.html as last resort.
 * - Hashed assets (/assets/*): cache first (their names change when they change).
 * - Never touches /api (always live data).
 */
const VERSION = 'v1'
const CACHE = `tae-${VERSION}`
const CORE = ['/offline.html', '/icon-192.png', '/manifest.webmanifest']

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', event => {
  event.waitUntil(
    caches
      .keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', event => {
  const req = event.request
  const url = new URL(req.url)
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return

  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(req).then(
        hit =>
          hit ||
          fetch(req).then(res => {
            if (res.ok) caches.open(CACHE).then(c => c.put(req, res.clone()))
            return res
          }),
      ),
    )
    return
  }

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then(res => {
          // The app is a single page: one saved copy of index.html serves every route offline.
          if (res.ok) caches.open(CACHE).then(c => c.put('/index.html', res.clone()))
          return res
        })
        .catch(() => caches.match('/index.html').then(hit => hit || caches.match('/offline.html'))),
    )
  }
})

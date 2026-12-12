/*
 * Tiny private analytics for the public page (see worker/analytics.ts).
 * Events are batched and sent with sendBeacon, so they never slow the page down.
 */

type Event = { event: string; detail?: string }

let queue: Event[] = []
let timer: ReturnType<typeof setTimeout> | null = null

function source(): string {
  try {
    const param = new URLSearchParams(location.search).get('src')
    if (param) sessionStorage.setItem('tae-src', param)
    const saved = sessionStorage.getItem('tae-src')
    if (saved) return saved
  } catch {
    // Private mode: fall through.
  }
  const ua = navigator.userAgent
  if (/Instagram/i.test(ua)) return 'instagram'
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) return 'facebook'
  if (/TikTok|musical_ly|BytedanceWebview/i.test(ua)) return 'tiktok'
  const ref = document.referrer
  if (!ref || new URL(ref).origin === location.origin) return 'direct'
  const host = new URL(ref).hostname
  if (host.includes('instagram')) return 'instagram'
  if (host.includes('facebook')) return 'facebook'
  if (host.includes('google')) return 'google'
  if (host.includes('whatsapp') || host === 'wa.me') return 'whatsapp'
  if (host.includes('tiktok')) return 'tiktok'
  return 'other'
}

function device(): string {
  const w = window.innerWidth
  if (w < 768) return 'mobile'
  if (w < 1100 && navigator.maxTouchPoints > 0) return 'tablet'
  return 'desktop'
}

function flush() {
  if (timer) clearTimeout(timer)
  timer = null
  if (!queue.length) return
  const body = JSON.stringify({ events: queue, path: location.pathname.startsWith('/cita/') ? '/cita' : location.pathname, source: source(), device: device() })
  queue = []
  const blob = new Blob([body], { type: 'text/plain' })
  if (!navigator.sendBeacon?.('/api/public/track', blob)) fetch('/api/public/track', { method: 'POST', body, keepalive: true }).catch(() => {})
}

export function track(event: string, detail?: string) {
  queue.push({ event, detail })
  if (queue.length >= 15) return flush()
  if (!timer) timer = setTimeout(flush, 1500)
}

if (typeof window !== 'undefined') {
  addEventListener('pagehide', flush)
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush())
}

/** Records once when a section reaches the middle of the screen (works for very tall sections too). */
export function observeSections(root: HTMLElement) {
  const seen = new Set<string>()
  const io = new IntersectionObserver(
    entries => {
      for (const e of entries) {
        const name = (e.target as HTMLElement).dataset.track
        if (e.isIntersecting && name && !seen.has(name)) {
          seen.add(name)
          track('section', name)
        }
      }
    },
    { rootMargin: '0px 0px -50% 0px', threshold: 0 },
  )
  root.querySelectorAll<HTMLElement>('[data-track]').forEach(el => io.observe(el))
  return () => io.disconnect()
}

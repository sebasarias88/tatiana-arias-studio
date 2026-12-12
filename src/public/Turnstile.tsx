import { useEffect, useRef } from 'react'

declare global {
  interface Window {
    turnstile?: { render: (el: HTMLElement, opts: { sitekey: string; callback: (t: string) => void; 'expired-callback': () => void; language: string; theme: string }) => string; remove: (id: string) => void }
  }
}

/** Cloudflare Turnstile (free, privacy-friendly anti-spam). Renders nothing when no site key is configured. */
export function Turnstile({ siteKey, onToken }: { siteKey: string | null; onToken: (t: string | null) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!siteKey || !ref.current) return
    let id: string | null = null
    let cancelled = false
    const mount = () => {
      if (cancelled || !ref.current || !window.turnstile) return
      id = window.turnstile.render(ref.current, { sitekey: siteKey, callback: t => onToken(t), 'expired-callback': () => onToken(null), language: 'es', theme: 'light' })
    }
    if (window.turnstile) mount()
    else {
      const s = document.createElement('script')
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
      s.async = true
      s.onload = mount
      document.head.appendChild(s)
    }
    return () => {
      cancelled = true
      if (id && window.turnstile) window.turnstile.remove(id)
    }
  }, [siteKey, onToken])
  return siteKey ? <div ref={ref} className="min-h-16" /> : null
}

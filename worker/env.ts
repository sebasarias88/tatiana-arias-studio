export interface Env {
  /** Database (D1). */
  DB: D1Database
  /** Static assets of the React app (bound automatically by Wrangler). */
  ASSETS: Fetcher
  /** Cloudflare Turnstile (anti-spam on the public booking form). Optional: without it the check is skipped. */
  TURNSTILE_SITE_KEY?: string
  /** Secret (wrangler secret put TURNSTILE_SECRET_KEY). */
  TURNSTILE_SECRET_KEY?: string
}

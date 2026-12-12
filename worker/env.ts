export interface Env {
  /** Database (D1). */
  DB: D1Database
  /** Static assets of the React app (bound automatically by Wrangler). */
  ASSETS: Fetcher
  /** Photos (Workers KV, free without a card). */
  MEDIA_KV?: KVNamespace
  /** Optional: photos in R2 instead of KV (needs a payment method on the Cloudflare account). */
  MEDIA_R2?: R2Bucket
  /** Web Push public key (wrangler.jsonc vars, set by `pnpm setup:push`). */
  VAPID_PUBLIC_KEY?: string
  /** Secret: Web Push private key as JWK JSON (wrangler secret put VAPID_PRIVATE_KEY). */
  VAPID_PRIVATE_KEY?: string
  /** Cloudflare Turnstile (anti-spam on the public booking form). Optional: without it the check is skipped. */
  TURNSTILE_SITE_KEY?: string
  /** Secret (wrangler secret put TURNSTILE_SECRET_KEY). */
  TURNSTILE_SECRET_KEY?: string
}

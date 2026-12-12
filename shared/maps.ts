import type { BusinessSettings } from './types'

/*
 * Map links for the studio, free and without API keys:
 * the Google Maps embed by search query, plus "how to get there" links for Google Maps and Waze.
 */

/** Text Google uses to place the pin; null when there's no street address yet. */
export function mapQuery(b: BusinessSettings): string | null {
  const address = b.address?.trim()
  if (!address) return null
  return `${address}, ${b.city}, Colombia`
}

export const mapEmbedUrl = (query: string) => `https://www.google.com/maps?q=${encodeURIComponent(query)}&hl=es&z=16&output=embed`

export const googleDirectionsUrl = (b: BusinessSettings, query: string) => b.mapsUrl || `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(query)}`

export const wazeUrl = (query: string) => `https://waze.com/ul?q=${encodeURIComponent(query)}&navigate=yes`

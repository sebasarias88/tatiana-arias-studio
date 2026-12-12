import type { BusinessSettings } from './types'

/*
 * Map links for the studio, free and without API keys:
 * the Google Maps embed, plus "how to get there" links for Google Maps and Waze.
 * Exact coordinates win over the street address (Google sometimes places an address a block off).
 */

/** "4.5440001,-75.6914083" from anything like "(4.5440001, -75.6914083)"; null if it isn't a valid pair. */
export function parseCoords(text: string | null | undefined): string | null {
  const m = /(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)/.exec(text ?? '')
  if (!m) return null
  const lat = Number(m[1])
  const lng = Number(m[2])
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) return null
  return `${lat},${lng}`
}

/** What the map points at: exact coordinates, else the street address; null = no map. */
export function mapQuery(b: BusinessSettings): string | null {
  const coords = parseCoords(b.coords)
  if (coords) return coords
  const address = b.address?.trim()
  return address ? `${address}, ${b.city}, Colombia` : null
}

export const mapEmbedUrl = (query: string) => `https://www.google.com/maps?q=${encodeURIComponent(query)}&hl=es&z=17&output=embed`

export const googleDirectionsUrl = (b: BusinessSettings, query: string) => b.mapsUrl || `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(query)}`

export const wazeUrl = (b: BusinessSettings, query: string) => {
  const coords = parseCoords(b.coords)
  return coords ? `https://waze.com/ul?ll=${encodeURIComponent(coords)}&navigate=yes` : `https://waze.com/ul?q=${encodeURIComponent(query)}&navigate=yes`
}

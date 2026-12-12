const TZ = 'America/Bogota'

const money = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 })
export const formatMoney = (n: number | null | undefined) => (n == null ? 'Precio a consultar' : money.format(n))

const timeFmt = new Intl.DateTimeFormat('es-CO', { timeZone: TZ, hour: 'numeric', minute: '2-digit', hour12: true })
/** "3:00 p. m." */
export const formatTime = (iso: string) => timeFmt.format(new Date(iso)).replace(/\s+/g, ' ')

const longFmt = new Intl.DateTimeFormat('es-CO', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' })
/** "viernes, 19 de diciembre" → "viernes 19 de diciembre" */
export const formatLongDate = (iso: string) => longFmt.format(new Date(iso)).replace(',', '')

const shortFmt = new Intl.DateTimeFormat('es-CO', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' })
/** "vie 19 dic" */
export const formatShortDate = (iso: string) => shortFmt.format(new Date(iso)).replace(/[.,]/g, '')

/** Local day "YYYY-MM-DD" as an instant at noon, handy for the formatters above. */
export const dayToIso = (day: string) => `${day}T17:00:00.000Z`

export const formatDuration = (min: number) => {
  const h = Math.floor(min / 60)
  const m = min % 60
  if (!h) return `${m} min`
  return m ? `${h} h ${m} min` : `${h} h`
}

export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name

export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

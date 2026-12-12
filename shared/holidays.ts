import { addDays, weekday } from './time'

/**
 * Colombian public holidays (Ley 51 de 1983, "Ley Emiliani"): some are fixed,
 * others move to the next Monday, and a few depend on Easter.
 */

const pad = (n: number) => String(n).padStart(2, '0')
const day = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`

function easterSunday(year: number): string {
  // Anonymous Gregorian algorithm.
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  const dd = ((h + l - 7 * m + 114) % 31) + 1
  return day(year, month, dd)
}

const nextMonday = (d: string) => {
  const wd = weekday(d)
  return wd === 1 ? d : addDays(d, (8 - wd) % 7)
}

const cache = new Map<number, Map<string, string>>()

export function colombianHolidays(year: number): Map<string, string> {
  const hit = cache.get(year)
  if (hit) return hit
  const list: [string, string][] = [
    [day(year, 1, 1), 'Año Nuevo'],
    [nextMonday(day(year, 1, 6)), 'Reyes Magos'],
    [nextMonday(day(year, 3, 19)), 'San José'],
    [day(year, 5, 1), 'Día del Trabajo'],
    [nextMonday(day(year, 6, 29)), 'San Pedro y San Pablo'],
    [day(year, 7, 20), 'Independencia'],
    [day(year, 8, 7), 'Batalla de Boyacá'],
    [nextMonday(day(year, 8, 15)), 'Asunción de la Virgen'],
    [nextMonday(day(year, 10, 12)), 'Día de la Raza'],
    [nextMonday(day(year, 11, 1)), 'Todos los Santos'],
    [nextMonday(day(year, 11, 11)), 'Independencia de Cartagena'],
    [day(year, 12, 8), 'Inmaculada Concepción'],
    [day(year, 12, 25), 'Navidad'],
  ]
  const easter = easterSunday(year)
  list.push([addDays(easter, -3), 'Jueves Santo'])
  list.push([addDays(easter, -2), 'Viernes Santo'])
  list.push([addDays(easter, 43), 'Ascensión del Señor'])
  list.push([addDays(easter, 64), 'Corpus Christi'])
  list.push([addDays(easter, 71), 'Sagrado Corazón'])
  const map = new Map(list)
  cache.set(year, map)
  return map
}

export function holidayName(d: string): string | null {
  return colombianHolidays(Number(d.slice(0, 4))).get(d) ?? null
}

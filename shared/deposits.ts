import type { DepositRule, DepositSettings } from './types'

export interface DepositInput {
  settings: DepositSettings
  day: string
  clientRule: DepositRule
  clientNoShows: number
  serviceRules: DepositRule[]
  total: number | null
}

export interface DepositDecision {
  required: boolean
  amount: number | null
  reason: string
}

/**
 * Decides whether an appointment needs a deposit. First matching rule wins:
 * client → automatic after no-shows → season → service → global switch.
 */
export function decideDeposit(i: DepositInput): DepositDecision {
  const s = i.settings
  const amount = () => {
    if (s.mode === 'fixed') return s.value
    if (i.total == null) return null
    const raw = (i.total * s.value) / 100
    const r = Math.max(1, s.roundTo)
    return Math.ceil(raw / r) * r
  }
  if (i.clientRule === 'never') return { required: false, amount: null, reason: 'Clienta de confianza' }
  if (i.clientRule === 'always') return { required: true, amount: amount(), reason: 'Esta clienta siempre paga abono' }
  if (s.autoAlwaysAfterNoShows && i.clientNoShows >= s.autoAlwaysAfterNoShows) return { required: true, amount: amount(), reason: `Tiene ${i.clientNoShows} inasistencias` }
  const season = s.seasons.find(x => i.day >= x.from && i.day <= x.to)
  if (season) return { required: true, amount: amount(), reason: `Temporada: ${season.label}` }
  if (i.serviceRules.includes('always')) return { required: true, amount: amount(), reason: 'El servicio pide abono' }
  if (s.enabled && !i.serviceRules.every(r => r === 'never')) return { required: true, amount: amount(), reason: 'Abono general activo' }
  return { required: false, amount: null, reason: 'Sin abono' }
}

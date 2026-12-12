import type { AppointmentStatus, DepositStatus, PaymentMethod } from '@shared/types'
import { cx } from '@/components/ui'

export const statusLabel: Record<AppointmentStatus, string> = {
  pending: 'Por confirmar',
  confirmed: 'Confirmada',
  arrived: 'En atención',
  completed: 'Terminada',
  no_show: 'No vino',
  cancelled: 'Cancelada',
}

/** Card colors per state (left bar + soft fill). */
export const statusTone: Record<AppointmentStatus, { bar: string; fill: string; badge: string }> = {
  pending: { bar: 'bg-sand', fill: 'bg-sand/20', badge: 'bg-sand/35 text-ink' },
  confirmed: { bar: 'bg-wine', fill: 'bg-blush', badge: 'bg-blush text-wine' },
  arrived: { bar: 'bg-wine-dark', fill: 'bg-nude/60', badge: 'bg-wine text-white' },
  completed: { bar: 'bg-sage', fill: 'bg-sage/12', badge: 'bg-sage/20 text-ink' },
  no_show: { bar: 'bg-danger/60', fill: 'bg-danger/5', badge: 'bg-danger/10 text-danger' },
  cancelled: { bar: 'bg-muted/40', fill: 'bg-ink/4', badge: 'bg-ink/8 text-muted' },
}

export function StatusBadge({ status }: { status: AppointmentStatus }) {
  return <span className={cx('inline-flex h-6 shrink-0 items-center rounded-full px-2.5 text-xs font-semibold whitespace-nowrap', statusTone[status].badge)}>{statusLabel[status]}</span>
}

export const depositLabel: Record<DepositStatus, string> = {
  none: 'Sin abono',
  pending: 'Abono pendiente',
  received: 'Abono recibido',
  refunded: 'Abono devuelto',
  forfeited: 'Abono perdido (no vino)',
}

export const methodLabel: Record<PaymentMethod, string> = {
  cash: 'Efectivo',
  nequi: 'Nequi',
  daviplata: 'Daviplata',
  transfer: 'Transferencia / Bre-B',
  card: 'Tarjeta',
  other: 'Otro',
}

export const methodOptions = (Object.keys(methodLabel) as PaymentMethod[]).map(m => ({ value: m, label: methodLabel[m] }))

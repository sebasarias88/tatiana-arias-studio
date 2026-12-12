import { formatMoney, formatTime } from '@shared/format'
import type { AppointmentSummary } from '@shared/types'
import { cx } from '@/components/ui'
import { statusTone, StatusBadge } from './status'

export function AppointmentCard({ a, onOpen, compact }: { a: AppointmentSummary; onOpen: (id: string) => void; compact?: boolean }) {
  const tone = statusTone[a.status]
  const crossed = a.status === 'cancelled' || a.status === 'no_show'
  return (
    <button type="button" onClick={() => onOpen(a.id)} className={cx('flex w-full overflow-hidden rounded-2xl text-left ring-1 ring-nude/60 transition-transform active:scale-[0.99]', tone.fill)}>
      <span className={cx('w-1.5 shrink-0', tone.bar)} aria-hidden />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5 px-3.5 py-3">
        <span className="flex items-center justify-between gap-2">
          <span className={cx('text-[15px] font-semibold tabular-nums', crossed && 'line-through opacity-60')}>{formatTime(a.startsAt)}</span>
          {!compact && <StatusBadge status={a.status} />}
        </span>
        <span className={cx('truncate font-semibold', crossed && 'line-through opacity-60')}>{a.clientName}</span>
        <span className="truncate text-sm text-muted">
          {a.services.map(s => s.name).join(' + ')}
          {!compact && a.expectedTotal != null && ` · ${formatMoney(a.expectedTotal)}`}
        </span>
      </span>
    </button>
  )
}

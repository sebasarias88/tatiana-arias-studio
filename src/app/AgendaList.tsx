import { useQuery } from '@tanstack/react-query'
import { Globe, Image as ImageIcon, Search, Wallet } from 'lucide-react'
import { useMemo, useState } from 'react'
import { capitalize, dayToIso, formatDuration, formatLongDate, formatMoney, formatTime } from '@shared/format'
import { searchKey } from '@shared/phone'
import { addDays, localDay, todayLocal } from '@shared/time'
import type { AppointmentSummary } from '@shared/types'
import { api } from '@/lib/api'
import { Card, cx, EmptyState, ErrorBox, Skeleton, TextInput } from '@/components/ui'
import { StatusBadge, statusTone } from './status'

/*
 * "Lista": every upcoming appointment as cards, grouped by day, so Tatiana sees everything
 * booked at a glance without moving through the calendar.
 */

type Filter = 'all' | 'pending' | 'confirmed' | 'deposit'
const filters: { value: Filter; label: string }[] = [
  { value: 'all', label: 'Todas' },
  { value: 'pending', label: 'Por confirmar' },
  { value: 'confirmed', label: 'Confirmadas' },
  { value: 'deposit', label: 'Abono pendiente' },
]

const matches = (a: AppointmentSummary, f: Filter) =>
  f === 'all' ? true : f === 'pending' ? a.status === 'pending' : f === 'confirmed' ? a.status === 'confirmed' || a.status === 'arrived' : a.depositRequired && a.depositStatus === 'pending'

export const useUpcoming = () => useQuery({ queryKey: ['calendar', 'upcoming'], queryFn: () => api<AppointmentSummary[]>('admin/appointments/upcoming'), refetchInterval: 60_000 })

function dayLabel(day: string) {
  const today = todayLocal()
  const long = capitalize(formatLongDate(dayToIso(day)))
  if (day === today) return { title: 'Hoy', sub: long }
  if (day === addDays(today, 1)) return { title: 'Mañana', sub: long }
  return { title: long, sub: null }
}

export function AgendaList({ onOpen }: { onOpen: (id: string) => void }) {
  const { data, isPending, isError, refetch } = useUpcoming()
  const [filter, setFilter] = useState<Filter>('all')
  const [q, setQ] = useState('')

  const list = useMemo(() => {
    const key = searchKey(q.trim())
    return (data ?? []).filter(a => matches(a, filter) && (!key || searchKey(a.clientName).includes(key) || a.clientPhone.includes(q.replace(/\D/g, '') || '§')))
  }, [data, filter, q])
  const groups = useMemo(() => {
    const map = new Map<string, AppointmentSummary[]>()
    for (const a of list) {
      const d = localDay(a.startsAt)
      map.set(d, [...(map.get(d) ?? []), a])
    }
    return [...map.entries()]
  }, [list])

  const all = data ?? []
  const pending = all.filter(a => a.status === 'pending').length
  // Gifts are not charged, so they don't count in what she expects to earn.
  const expected = all.reduce((n, a) => n + (a.complimentary ? 0 : (a.expectedTotal ?? 0)), 0)

  return (
    <div className="flex flex-col gap-4">
      {isPending ? (
        <div className="grid grid-cols-3 gap-2">
          {[0, 1, 2].map(i => (
            <Skeleton key={i} className="h-[4.5rem]" />
          ))}
        </div>
      ) : (
        data && (
          <div className="grid grid-cols-3 gap-2">
            <Stat value={String(all.length)} label={all.length === 1 ? 'cita próxima' : 'citas próximas'} />
            <Stat value={String(pending)} label="por confirmar" tone={pending ? 'warn' : undefined} onClick={pending ? () => setFilter('pending') : undefined} />
            <Stat value={formatMoney(expected)} label="esperado" small />
          </div>
        )
      )}

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="relative lg:w-80">
          <Search className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted" />
          <TextInput value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar clienta" className="pl-10" aria-label="Buscar en las citas" />
        </div>
        <div className="-mx-4 flex scroll-px-4 gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] lg:mx-0 lg:px-0" role="radiogroup" aria-label="Filtro">
          {filters.map(f => (
            <button
              key={f.value}
              type="button"
              role="radio"
              aria-checked={filter === f.value}
              onClick={() => setFilter(f.value)}
              className={cx('h-9 shrink-0 rounded-full px-4 text-sm font-semibold ring-1', filter === f.value ? 'bg-wine text-white ring-wine' : 'bg-surface ring-nude')}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {isPending ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-5 w-40" />
          <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2, 3].map(i => (
              <Skeleton key={i} className="h-28" />
            ))}
          </div>
        </div>
      ) : isError ? (
        <ErrorBox message="No se pudieron cargar las citas." onRetry={() => refetch()} />
      ) : !groups.length ? (
        <EmptyState title={filter !== 'all' || q ? 'Sin resultados' : 'No tienes citas próximas'}>
          {filter !== 'all' || q ? 'Prueba con otro filtro o búsqueda.' : 'Cuando agendes o te reserven, aparecen aquí en orden.'}
        </EmptyState>
      ) : (
        groups.map(([day, items]) => {
          const label = dayLabel(day)
          const total = items.reduce((n, a) => n + (a.complimentary ? 0 : (a.expectedTotal ?? 0)), 0)
          return (
            <section key={day} aria-label={label.sub ?? label.title}>
              <div className="mb-2 flex items-baseline justify-between gap-3 px-1">
                <h2 className="font-semibold">
                  {label.title}
                  {label.sub && <span className="ml-2 text-sm font-normal text-muted">{label.sub}</span>}
                </h2>
                <span className="shrink-0 text-sm text-muted">
                  {items.length} {items.length === 1 ? 'cita' : 'citas'}
                  {total > 0 && ` · ${formatMoney(total)}`}
                </span>
              </div>
              <ul className="grid gap-2 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                {items.map(a => (
                  <li key={a.id}>
                    <ListCard a={a} onOpen={onOpen} />
                  </li>
                ))}
              </ul>
            </section>
          )
        })
      )}
    </div>
  )
}

function Stat({ value, label, tone, small, onClick }: { value: string; label: string; tone?: 'warn'; small?: boolean; onClick?: () => void }) {
  const body = (
    <>
      <p className={cx('font-semibold tabular-nums', small ? 'text-lg leading-7' : 'text-2xl', tone === 'warn' && 'text-wine')}>{value}</p>
      <p className="text-xs text-muted">{label}</p>
    </>
  )
  return onClick ? (
    <button type="button" onClick={onClick} className="rounded-card bg-surface p-3 text-left ring-1 ring-nude/60 hover:bg-blush/40">
      {body}
    </button>
  ) : (
    <Card className="!p-3">{body}</Card>
  )
}

function ListCard({ a, onOpen }: { a: AppointmentSummary; onOpen: (id: string) => void }) {
  const tone = statusTone[a.status]
  const minutes = Math.round((new Date(a.endsAt).getTime() - new Date(a.startsAt).getTime()) / 60000)
  const depositPending = a.depositRequired && a.depositStatus === 'pending'
  return (
    <button
      type="button"
      onClick={() => onOpen(a.id)}
      className="flex h-full w-full overflow-hidden rounded-2xl bg-surface text-left ring-1 ring-nude/60 transition-[transform,box-shadow] hover:shadow-sm active:scale-[0.99]"
    >
      <span className={cx('w-1.5 shrink-0', tone.bar)} aria-hidden />
      <span className="flex min-w-0 flex-1 flex-col gap-1 px-3.5 py-3">
        <span className="flex items-start justify-between gap-2">
          <span className="min-w-0">
            <span className="block text-lg leading-6 font-semibold tabular-nums">{formatTime(a.startsAt)}</span>
            <span className="block text-xs text-muted tabular-nums">
              hasta {formatTime(a.endsAt)} · {formatDuration(minutes)}
            </span>
          </span>
          <StatusBadge status={a.status} />
        </span>
        <span className="truncate text-base font-semibold">{a.clientName}</span>
        <span className="line-clamp-2 text-sm text-muted">{a.services.map(s => s.name).join(' + ')}</span>
        <span className="mt-1 flex flex-wrap items-center gap-1.5">
          {a.complimentary ? (
            <span className="inline-flex items-center rounded-full bg-sand/40 px-2 py-0.5 text-xs font-semibold">🎁 Obsequio</span>
          ) : (
            a.expectedTotal != null && <span className="text-sm font-semibold text-wine tabular-nums">{formatMoney(a.expectedTotal)}</span>
          )}
          {a.source === 'online' && (
            <span className="inline-flex items-center gap-1 rounded-full bg-blush px-2 py-0.5 text-xs font-medium text-wine">
              <Globe className="size-3" /> En línea
            </span>
          )}
          {a.referencePhotos > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-blush px-2 py-0.5 text-xs font-medium text-wine">
              <ImageIcon className="size-3" /> {a.referencePhotos === 1 ? 'Foto del diseño' : `${a.referencePhotos} fotos del diseño`}
            </span>
          )}
          {depositPending && (
            <span className="inline-flex items-center gap-1 rounded-full bg-sand/35 px-2 py-0.5 text-xs font-medium">
              <Wallet className="size-3" /> Abono pendiente
            </span>
          )}
        </span>
      </span>
    </button>
  )
}

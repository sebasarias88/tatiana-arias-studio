import { Link } from '@tanstack/react-router'
import { ChevronRight, Search, UserPlus } from 'lucide-react'
import { useDeferredValue, useMemo, useState } from 'react'
import { formatShortDate } from '@shared/format'
import { formatPhone } from '@shared/phone'
import { daysBetween, localDay, todayLocal } from '@shared/time'
import type { ClientListItem } from '@shared/types'
import { api } from '@/lib/api'
import { useAction, useClients } from '@/lib/queries'
import { DuplicatesCard } from './ClientCleanup'
import { BirthdayField, completeBirthday } from '@/components/BirthdayField'
import { SharedPhoneNotice, useSharedPhone } from '@/components/SharedPhone'
import { Button, cx, EmptyState, ErrorBox, Field, Sheet, SkeletonList, TextInput } from '@/components/ui'

type Filter = 'all' | 'frequent' | 'new' | 'inactive' | 'birthday'
const filters: { value: Filter; label: string }[] = [
  { value: 'all', label: 'Todas' },
  { value: 'frequent', label: 'Frecuentes' },
  { value: 'new', label: 'Nuevas' },
  { value: 'inactive', label: 'Hace rato no vienen' },
  { value: 'birthday', label: 'Cumplen este mes' },
]

function matches(c: ClientListItem, f: Filter) {
  const today = todayLocal()
  if (f === 'frequent') return c.visits >= 4
  if (f === 'new') return daysBetween(localDay(c.createdAt), today) <= 30
  if (f === 'inactive') return !!c.lastVisit && !c.nextAppointment && daysBetween(localDay(c.lastVisit), today) > 45
  if (f === 'birthday') return !!c.birthday && c.birthday.slice(0, 2) === today.slice(5, 7)
  return true
}

export function Clients() {
  const [q, setQ] = useState('')
  const deferred = useDeferredValue(q)
  const [filter, setFilter] = useState<Filter>('all')
  const [creating, setCreating] = useState(false)
  const { data, isPending, isError, refetch, isFetching } = useClients(deferred)
  const list = useMemo(() => (data ?? []).filter(c => matches(c, filter)), [data, filter])

  return (
    <div className="flex flex-col gap-4">
      <header className="flex items-center justify-between gap-2">
        <h1 className="font-display text-4xl font-semibold">Clientas</h1>
        <Button size="sm" variant="soft" icon={<UserPlus className="size-4" />} onClick={() => setCreating(true)}>
          Nueva
        </Button>
      </header>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
        <div className="relative lg:w-96 lg:shrink-0">
          <Search className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted" />
          <TextInput value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar por nombre o número" className="pl-10" aria-label="Buscar clienta" aria-busy={isFetching || undefined} />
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

      {!q && <DuplicatesCard />}

      {isPending ? (
        <SkeletonList rows={6} />
      ) : isError ? (
        <ErrorBox message="No se pudieron cargar las clientas." onRetry={() => refetch()} />
      ) : list.length ? (
        <ul className="flex flex-col overflow-hidden rounded-card bg-surface ring-1 ring-nude/60">
          {/* Desktop: column headers */}
          <li
            aria-hidden
            className="hidden border-b border-nude/50 bg-blush/40 px-5 py-2.5 text-xs font-semibold tracking-wide text-muted uppercase lg:grid lg:grid-cols-[minmax(0,2.2fr)_minmax(0,1.2fr)_0.7fr_1fr_1fr_1.25rem] lg:gap-4"
          >
            <span>Clienta</span>
            <span>WhatsApp</span>
            <span>Visitas</span>
            <span>Última visita</span>
            <span>Próxima cita</span>
            <span />
          </li>
          {list.map(c => (
            <li key={c.id} className="border-b border-nude/50 last:border-0">
              <Link
                to="/app/clientas/$id"
                params={{ id: c.id }}
                className="flex items-center gap-3 px-4 py-3 hover:bg-blush/40 lg:items-center lg:px-5 lg:grid lg:grid-cols-[minmax(0,2.2fr)_minmax(0,1.2fr)_0.7fr_1fr_1fr_1.25rem] lg:gap-4"
              >
                <span className="flex min-w-0 flex-1 items-center gap-3">
                  <span className="grid size-11 shrink-0 place-items-center rounded-full bg-blush font-display text-lg font-semibold text-wine lg:size-10">{c.name.charAt(0).toUpperCase()}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{c.name}</span>
                    <span className="block truncate text-sm text-muted lg:hidden">
                      {formatPhone(c.phone)} · {c.visits} {c.visits === 1 ? 'visita' : 'visitas'}
                      {c.nextAppointment ? ` · próxima ${formatShortDate(c.nextAppointment)}` : c.lastVisit ? ` · última ${formatShortDate(c.lastVisit)}` : ''}
                    </span>
                  </span>
                </span>
                <span className="hidden text-sm tabular-nums lg:block">{formatPhone(c.phone)}</span>
                <span className="hidden text-sm tabular-nums lg:block">{c.visits}</span>
                <span className="hidden text-sm text-muted lg:block">{c.lastVisit ? formatShortDate(c.lastVisit) : '—'}</span>
                <span className={cx('hidden text-sm lg:block', c.nextAppointment ? 'font-semibold text-wine' : 'text-muted')}>{c.nextAppointment ? formatShortDate(c.nextAppointment) : '—'}</span>
                <ChevronRight className="size-5 shrink-0 text-muted" />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title={q || filter !== 'all' ? 'Sin resultados' : 'Aún no hay clientas'}>
          {q || filter !== 'all' ? 'Prueba con otra búsqueda o filtro.' : 'Se agregan solas cuando reservan en línea, o puedes crearlas tú.'}
        </EmptyState>
      )}
      <NewClientSheet open={creating} onClose={() => setCreating(false)} />
    </div>
  )
}

function NewClientSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [birthday, setBirthday] = useState<string | null>(null)
  const shared = useSharedPhone()
  const create = useAction((sharePhone: boolean) => api('admin/clients', { body: { name, phone, birthday: completeBirthday(birthday), sharePhone } }), {
    success: 'Clienta guardada',
    invalidate: [['clients']],
    onError: shared.handle,
    onSuccess: () => {
      shared.reset()
      setName('')
      setPhone('')
      setBirthday(null)
      onClose()
    },
  })
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Nueva clienta"
      footer={
        <Button block size="lg" loading={create.isPending && !create.variables} onClick={() => create.mutate(false)}>
          Guardar
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Nombre" htmlFor="new-name">
          <TextInput id="new-name" value={name} onChange={e => setName(e.target.value)} autoComplete="off" />
        </Field>
        <Field label="WhatsApp" htmlFor="new-phone" hint="10 dígitos, ej. 300 123 4567">
          <TextInput
            id="new-phone"
            type="tel"
            inputMode="tel"
            value={phone}
            onChange={e => {
              setPhone(e.target.value)
              shared.reset()
            }}
            autoComplete="off"
          />
        </Field>
        {shared.conflict && <SharedPhoneNotice message={shared.conflict} loading={create.isPending && !!create.variables} onConfirm={() => create.mutate(true)} />}
        <Field label="Cumpleaños (opcional)" htmlFor="new-bday" hint="Te aviso esa semana para que la felicites 🎂">
          <BirthdayField id="new-bday" value={birthday} onChange={setBirthday} />
        </Field>
      </div>
    </Sheet>
  )
}

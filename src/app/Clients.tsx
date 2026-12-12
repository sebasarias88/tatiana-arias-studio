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
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted" />
        <TextInput value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar por nombre o número" className="pl-10" aria-label="Buscar clienta" aria-busy={isFetching || undefined} />
      </div>
      <div className="-mx-4 flex scroll-px-4 gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none]" role="radiogroup" aria-label="Filtro">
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

      {!q && <DuplicatesCard />}

      {isPending ? (
        <SkeletonList rows={6} />
      ) : isError ? (
        <ErrorBox message="No se pudieron cargar las clientas." onRetry={() => refetch()} />
      ) : list.length ? (
        <ul className="flex flex-col overflow-hidden rounded-card bg-surface ring-1 ring-nude/60">
          {list.map(c => (
            <li key={c.id} className="border-b border-nude/50 last:border-0">
              <Link to="/app/clientas/$id" params={{ id: c.id }} className="flex items-center gap-3 px-4 py-3 hover:bg-blush/40">
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-blush font-display text-lg font-semibold text-wine">{c.name.charAt(0).toUpperCase()}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{c.name}</span>
                  <span className="block truncate text-sm text-muted">
                    {formatPhone(c.phone)} · {c.visits} {c.visits === 1 ? 'visita' : 'visitas'}
                    {c.nextAppointment ? ` · próxima ${formatShortDate(c.nextAppointment)}` : c.lastVisit ? ` · última ${formatShortDate(c.lastVisit)}` : ''}
                  </span>
                </span>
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
  const create = useAction(() => api('admin/clients', { body: { name, phone, birthday: completeBirthday(birthday) } }), {
    success: 'Clienta guardada',
    invalidate: [['clients']],
    onSuccess: () => {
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
        <Button block size="lg" loading={create.isPending} onClick={() => create.mutate(undefined)}>
          Guardar
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Nombre" htmlFor="new-name">
          <TextInput id="new-name" value={name} onChange={e => setName(e.target.value)} autoComplete="off" />
        </Field>
        <Field label="WhatsApp" htmlFor="new-phone" hint="10 dígitos, ej. 300 123 4567">
          <TextInput id="new-phone" type="tel" inputMode="tel" value={phone} onChange={e => setPhone(e.target.value)} autoComplete="off" />
        </Field>
        <Field label="Cumpleaños (opcional)" htmlFor="new-bday" hint="Te aviso esa semana para que la felicites 🎂">
          <BirthdayField id="new-bday" value={birthday} onChange={setBirthday} />
        </Field>
      </div>
    </Sheet>
  )
}

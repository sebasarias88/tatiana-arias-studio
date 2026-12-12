import { BirthdayField, completeBirthday } from '@/components/BirthdayField'
import { useQuery } from '@tanstack/react-query'
import { Check, Search, UserPlus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { formatDuration, formatMoney, formatShortDate, formatTime, dayToIso } from '@shared/format'
import { formatPhone } from '@shared/phone'
import { addDays, hhmmToMinutes, localDay, toIso, todayLocal } from '@shared/time'
import type { ClientListItem, Service } from '@shared/types'
import { api } from '@/lib/api'
import { useAction, useBootstrap, useClients } from '@/lib/queries'
import { Button, cx, Field, Skeleton, TextInput } from '@/components/ui'

// ---------------------------------------------------------------- services

export function ServiceChips({ selected, onChange }: { selected: string[]; onChange: (ids: string[]) => void }) {
  const { data } = useBootstrap()
  if (!data) return <Skeleton className="h-40" />
  const services = data.services.filter(s => s.active)
  const toggle = (id: string) => onChange(selected.includes(id) ? selected.filter(x => x !== id) : [...selected, id])
  return (
    <div className="flex flex-col gap-4">
      {data.categories
        .filter(c => c.active && services.some(s => s.categoryId === c.id))
        .map(c => (
          <div key={c.id}>
            <p className="mb-2 text-sm font-semibold text-muted">{c.name}</p>
            <div className="flex flex-wrap gap-2">
              {services
                .filter(s => s.categoryId === c.id)
                .map(s => {
                  const on = selected.includes(s.id)
                  return (
                    <button
                      key={s.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggle(s.id)}
                      className={cx('flex min-h-11 items-center gap-2 rounded-2xl px-3.5 py-2 text-left text-sm ring-1 transition-colors', on ? 'bg-wine text-white ring-wine' : 'bg-surface ring-nude hover:bg-blush/60')}
                    >
                      {on && <Check className="size-4 shrink-0" />}
                      <span>
                        <span className="block font-semibold">{s.name}</span>
                        <span className={cx('block text-xs', on ? 'text-white/80' : 'text-muted')}>
                          {s.price == null ? 'Sin precio' : formatMoney(s.price)} · {formatDuration(s.durationMin)}
                        </span>
                      </span>
                    </button>
                  )
                })}
            </div>
          </div>
        ))}
    </div>
  )
}

export function servicesSummary(all: Service[], ids: string[]) {
  const list = ids.map(id => all.find(s => s.id === id)).filter((s): s is Service => !!s)
  return {
    list,
    duration: list.reduce((s, x) => s + x.durationMin, 0),
    total: list.some(s => s.price == null) ? null : list.reduce((s, x) => s + (x.price ?? 0), 0),
    hasMain: list.some(s => s.kind === 'service'),
  }
}

// ---------------------------------------------------------------- day + time

export function DayTimePicker({ serviceIds, value, onChange, excludeId, force, onForce }: { serviceIds: string[]; value: string | null; onChange: (iso: string | null) => void; excludeId?: string; force: boolean; onForce: (v: boolean) => void }) {
  const today = todayLocal()
  const [day, setDay] = useState(value ? localDay(value) : today)
  const [manual, setManual] = useState('')
  const days = useMemo(() => Array.from({ length: 21 }, (_, i) => addDays(today, i)), [today])
  const enabled = serviceIds.length > 0
  const slots = useQuery({
    queryKey: ['slots', day, serviceIds.join(','), excludeId],
    queryFn: () => api<{ slots: string[]; durationMin: number }>(`admin/slots?day=${day}&services=${serviceIds.join(',')}${excludeId ? `&exclude=${excludeId}` : ''}`),
    enabled,
  })
  const pick = (d: string) => {
    setDay(d)
    onChange(null)
    onForce(false)
  }
  return (
    <div className="flex flex-col gap-3">
      <div className="-mx-5 flex snap-x scroll-px-5 gap-2 overflow-x-auto px-5 py-1 [scrollbar-width:none]" role="radiogroup" aria-label="Día">
        {days.map(d => {
          const on = d === day
          const label = formatShortDate(dayToIso(d)).split(' ')
          return (
            <button
              key={d}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => pick(d)}
              className={cx('flex h-16 w-14 shrink-0 snap-start flex-col items-center justify-center rounded-2xl text-sm ring-1', on ? 'bg-wine text-white ring-wine' : 'bg-surface ring-nude')}
            >
              <span className={cx('text-[11px] uppercase', on ? 'text-white/80' : 'text-muted')}>{d === today ? 'hoy' : label[0]}</span>
              <span className="text-lg font-semibold">{label[1]}</span>
              <span className={cx('text-[11px]', on ? 'text-white/80' : 'text-muted')}>{label[2]}</span>
            </button>
          )
        })}
      </div>
      <label className="flex items-center gap-2 text-sm text-muted">
        Otra fecha:
        <input type="date" value={day} onChange={e => e.target.value && pick(e.target.value)} className="rounded-xl bg-surface px-3 py-2 text-ink ring-1 ring-nude" />
      </label>

      {!enabled ? (
        <p className="text-sm text-muted">Primero elige los servicios para ver las horas libres.</p>
      ) : slots.isPending ? (
        <div role="status" aria-busy className="flex flex-wrap gap-2">
          <span className="sr-only">Cargando horas…</span>
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-11 w-24 rounded-full" />
          ))}
        </div>
      ) : slots.data?.slots.length ? (
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Hora">
          {slots.data.slots.map(s => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={value === s && !force}
              onClick={() => {
                onForce(false)
                onChange(s)
              }}
              className={cx('h-11 rounded-full px-4 text-sm font-semibold ring-1', value === s && !force ? 'bg-wine text-white ring-wine' : 'bg-surface ring-nude')}
            >
              {formatTime(s)}
            </button>
          ))}
        </div>
      ) : (
        <p className="rounded-2xl bg-blush px-4 py-3 text-sm">No hay espacios libres este día para esa duración.</p>
      )}

      <details className="rounded-2xl bg-surface px-4 py-3 ring-1 ring-nude" open={force}>
        <summary className="cursor-pointer text-sm font-semibold">Poner otra hora (fuera de horario o encima de otra cita)</summary>
        <div className="mt-3 flex items-end gap-2">
          <Field label="Hora" htmlFor="manual-time">
            <input id="manual-time" type="time" value={manual} onChange={e => setManual(e.target.value)} className="h-12 rounded-2xl bg-cream px-4 ring-1 ring-nude" />
          </Field>
          <Button
            variant="secondary"
            disabled={hhmmToMinutes(manual) == null}
            onClick={() => {
              const m = hhmmToMinutes(manual)
              if (m == null) return
              onForce(true)
              onChange(toIso(day, m))
            }}
          >
            Usar esta hora
          </Button>
        </div>
        {force && value && <p className="mt-2 text-sm text-danger">Ojo: {formatTime(value)} puede cruzarse con otra cita o estar fuera de tu horario. Se guardará igual.</p>}
      </details>
    </div>
  )
}

// ---------------------------------------------------------------- client

export function ClientPicker({ value, onChange }: { value: ClientListItem | null; onChange: (c: ClientListItem | null) => void }) {
  const [q, setQ] = useState('')
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [birthday, setBirthday] = useState<string | null>(null)
  const clients = useClients(q)
  const create = useAction((v: { name: string; phone: string; birthday: string | null }) => api<ClientListItem>('admin/clients', { body: v }), {
    invalidate: [['clients']],
    onSuccess: c => {
      onChange(c)
      setCreating(false)
      setBirthday(null)
    },
  })

  if (value)
    return (
      <div className="flex items-center justify-between gap-3 rounded-2xl bg-blush px-4 py-3">
        <div>
          <p className="font-semibold">{value.name}</p>
          <p className="text-sm text-muted">{formatPhone(value.phone)}</p>
        </div>
        <Button size="sm" variant="secondary" onClick={() => onChange(null)}>
          Cambiar
        </Button>
      </div>
    )

  if (creating)
    return (
      <div className="flex flex-col gap-3 rounded-2xl bg-surface p-4 ring-1 ring-nude">
        <Field label="Nombre" htmlFor="nc-name">
          <TextInput id="nc-name" value={name} onChange={e => setName(e.target.value)} autoFocus autoComplete="off" />
        </Field>
        <Field label="WhatsApp" htmlFor="nc-phone" hint="10 dígitos, ej. 300 123 4567">
          <TextInput id="nc-phone" type="tel" inputMode="tel" value={phone} onChange={e => setPhone(e.target.value)} autoComplete="off" />
        </Field>
        <Field label="Cumpleaños (opcional)" htmlFor="nc-bday">
          <BirthdayField id="nc-bday" value={birthday} onChange={setBirthday} />
        </Field>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={() => setCreating(false)}>
            Cancelar
          </Button>
          <Button className="flex-1" loading={create.isPending} onClick={() => create.mutate({ name, phone, birthday: completeBirthday(birthday) })}>
            Guardar clienta
          </Button>
        </div>
      </div>
    )

  const list = clients.data ?? []
  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted" />
        <TextInput value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar por nombre o número" className="pl-10" aria-label="Buscar clienta" />
      </div>
      <Button
        variant="soft"
        icon={<UserPlus className="size-4" />}
        onClick={() => {
          setName(/\d/.test(q) ? '' : q)
          setPhone(/\d/.test(q) ? q : '')
          setCreating(true)
        }}
      >
        Nueva clienta
      </Button>
      {clients.isPending ? (
        <Skeleton className="h-32" />
      ) : (
        <ul className="flex max-h-60 flex-col overflow-y-auto rounded-2xl bg-surface ring-1 ring-nude">
          {list.slice(0, 30).map(c => (
            <li key={c.id}>
              <button type="button" onClick={() => onChange(c)} className="flex w-full items-center justify-between gap-3 border-b border-nude/50 px-4 py-3 text-left last:border-0 hover:bg-blush/50">
                <span className="font-medium">{c.name}</span>
                <span className="text-sm text-muted">{formatPhone(c.phone)}</span>
              </button>
            </li>
          ))}
          {!list.length && <li className="px-4 py-4 text-sm text-muted">{q ? 'No hay clientas con esa búsqueda.' : 'Aún no tienes clientas guardadas.'}</li>}
        </ul>
      )}
    </div>
  )
}

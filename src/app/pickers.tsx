import { BirthdayField, completeBirthday } from '@/components/BirthdayField'
import { SharedPhoneNotice, useSharedPhone } from '@/components/SharedPhone'
import { useQuery } from '@tanstack/react-query'
import { Check, PencilLine, Search, Trash2, UserPlus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { formatDuration, formatMoney, formatShortDate, formatTime, dayToIso } from '@shared/format'
import { formatPhone } from '@shared/phone'
import { addDays, hhmmToMinutes, localDay, localMinutes, minutesToHHMM, toIso, todayLocal } from '@shared/time'
import type { ClientListItem, CustomServiceInput, Service } from '@shared/types'
import { api } from '@/lib/api'
import { useAction, useBootstrap, useClients } from '@/lib/queries'
import { Button, cx, Field, IconButton, MoneyInput, Picker, Skeleton, TextInput } from '@/components/ui'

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
                      className={cx(
                        'flex min-h-11 items-center gap-2 rounded-2xl px-3.5 py-2 text-left text-sm ring-1 transition-colors',
                        on ? 'bg-wine text-white ring-wine' : 'bg-surface ring-nude hover:bg-blush/60',
                      )}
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

export function servicesSummary(all: Service[], ids: string[], custom: CustomDraft[] = []) {
  const list = ids.map(id => all.find(s => s.id === id)).filter((s): s is Service => !!s)
  const ready = custom.filter(isCustomReady)
  return {
    list,
    duration: list.reduce((s, x) => s + x.durationMin, 0) + ready.reduce((s, x) => s + x.durationMin, 0),
    total: list.some(s => s.price == null) ? null : list.reduce((s, x) => s + (x.price ?? 0), 0) + ready.reduce((s, x) => s + (x.price ?? 0), 0),
    hasMain: list.some(s => s.kind === 'service') || ready.length > 0,
    /** Minutes of custom services, for the free-time search. */
    customMin: ready.reduce((s, x) => s + x.durationMin, 0),
  }
}

// ---------------------------------------------------------------- one-off services

export interface CustomDraft {
  key: string
  name: string
  price: number | null
  durationMin: number
}

export const isCustomReady = (c: CustomDraft) => c.name.trim().length >= 2 && c.price != null
export const customPayload = (list: CustomDraft[]): CustomServiceInput[] => list.filter(isCustomReady).map(c => ({ name: c.name.trim(), price: c.price!, durationMin: c.durationMin }))

const durationOptions = [15, 30, 45, 60, 75, 90, 105, 120, 150, 180, 210, 240, 300, 360].map(m => ({ value: String(m), label: formatDuration(m) }))

/**
 * Services that aren't in her list (e.g. "Tintura de cabello" for a trusted client):
 * name, price and duration, charged and counted like any other.
 */
export function CustomServices({ value, onChange }: { value: CustomDraft[]; onChange: (v: CustomDraft[]) => void }) {
  const update = (key: string, patch: Partial<CustomDraft>) => onChange(value.map(c => (c.key === key ? { ...c, ...patch } : c)))
  return (
    <div className="flex flex-col gap-3">
      {value.map((c, i) => (
        <div key={c.key} className="flex flex-col gap-3 rounded-2xl bg-blush/50 p-3.5 ring-1 ring-nude/60">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold">Otro servicio {value.length > 1 ? i + 1 : ''}</p>
            <IconButton label="Quitar este servicio" onClick={() => onChange(value.filter(x => x.key !== c.key))}>
              <Trash2 className="size-4 text-danger" />
            </IconButton>
          </div>
          <Field label="¿Qué servicio es?" htmlFor={`cs-name-${c.key}`}>
            <TextInput id={`cs-name-${c.key}`} value={c.name} onChange={e => update(c.key, { name: e.target.value })} placeholder="Ej.: Tintura de cabello" autoComplete="off" />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Precio" htmlFor={`cs-price-${c.key}`}>
              <MoneyInput id={`cs-price-${c.key}`} value={c.price} onChange={v => update(c.key, { price: v })} />
            </Field>
            <Field label="Duración" htmlFor={`cs-dur-${c.key}`}>
              <Picker id={`cs-dur-${c.key}`} label="Duración" value={String(c.durationMin)} onChange={v => update(c.key, { durationMin: Number(v) })} options={durationOptions} searchable={false} />
            </Field>
          </div>
        </div>
      ))}
      {value.length < 3 && (
        <Button variant="secondary" icon={<PencilLine className="size-4" />} onClick={() => onChange([...value, { key: crypto.randomUUID(), name: '', price: null, durationMin: 60 }])}>
          {value.length ? 'Agregar otro servicio' : 'Otro servicio (no está en tu lista)'}
        </Button>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- day + time

export function DayTimePicker({
  serviceIds,
  extraMin = 0,
  value,
  onChange,
  excludeId,
  force,
  onForce,
}: {
  serviceIds: string[]
  /** Minutes of custom services (no catalog id). */
  extraMin?: number
  value: string | null
  onChange: (iso: string | null) => void
  excludeId?: string
  force: boolean
  onForce: (v: boolean) => void
}) {
  const today = todayLocal()
  const [day, setDay] = useState(value ? localDay(value) : today)
  const [manual, setManual] = useState('')
  const days = useMemo(() => Array.from({ length: 21 }, (_, i) => addDays(today, i)), [today])
  const enabled = serviceIds.length > 0 || extraMin > 0
  const slots = useQuery({
    queryKey: ['slots', day, serviceIds.join(','), extraMin, excludeId],
    queryFn: () => api<{ slots: string[]; durationMin: number }>(`admin/slots?day=${day}&services=${serviceIds.join(',')}&extra=${extraMin}${excludeId ? `&exclude=${excludeId}` : ''}`),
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
              <span className={cx('text-[11px]', on ? 'text-white/80' : 'text-muted')}>{label[label.length - 1]}</span>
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

/**
 * When an appointment already happened (registered afterwards): recent days going backwards,
 * any earlier date, and the time it started. No availability check — it already happened.
 */
export function PastDayTimePicker({ value, onChange }: { value: string | null; onChange: (iso: string | null) => void }) {
  const today = todayLocal()
  const [day, setDay] = useState(value ? localDay(value) : addDays(today, -1))
  const [time, setTime] = useState(value ? minutesToHHMM(localMinutes(value)) : '')
  const days = useMemo(() => Array.from({ length: 14 }, (_, i) => addDays(today, -i)), [today])
  const update = (d: string, t: string) => {
    setDay(d)
    setTime(t)
    const m = hhmmToMinutes(t)
    onChange(m == null ? null : toIso(d, m))
  }
  const future = value != null && new Date(value).getTime() > Date.now()
  return (
    <div className="flex flex-col gap-3">
      <div className="-mx-5 flex snap-x scroll-px-5 gap-2 overflow-x-auto px-5 py-1 [scrollbar-width:none]" role="radiogroup" aria-label="Día en que la atendiste">
        {days.map((d, i) => {
          const on = d === day
          const label = formatShortDate(dayToIso(d)).split(' ')
          return (
            <button
              key={d}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => update(d, time)}
              className={cx('flex h-16 w-14 shrink-0 snap-start flex-col items-center justify-center rounded-2xl text-sm ring-1', on ? 'bg-wine text-white ring-wine' : 'bg-surface ring-nude')}
            >
              <span className={cx('text-[11px] uppercase', on ? 'text-white/80' : 'text-muted')}>{i === 0 ? 'hoy' : i === 1 ? 'ayer' : label[0]}</span>
              <span className="text-lg font-semibold">{label[1]}</span>
              <span className={cx('text-[11px]', on ? 'text-white/80' : 'text-muted')}>{label[label.length - 1]}</span>
            </button>
          )
        })}
      </div>
      <label className="flex items-center gap-2 text-sm text-muted">
        Otra fecha:
        <input
          type="date"
          value={day}
          max={today}
          min={addDays(today, -365)}
          onChange={e => e.target.value && e.target.value <= today && update(e.target.value, time)}
          className="rounded-xl bg-surface px-3 py-2 text-ink ring-1 ring-nude"
        />
      </label>
      <Field label="¿A qué hora llegó?" htmlFor="past-time" error={future ? 'Esa hora aún no ha llegado' : null}>
        <input id="past-time" type="time" value={time} onChange={e => update(day, e.target.value)} className="h-12 w-40 rounded-2xl bg-surface px-4 ring-1 ring-nude" />
      </Field>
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
  const shared = useSharedPhone()
  const create = useAction((v: { name: string; phone: string; birthday: string | null; sharePhone: boolean }) => api<ClientListItem>('admin/clients', { body: v }), {
    invalidate: [['clients']],
    onError: shared.handle,
    onSuccess: c => {
      shared.reset()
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
          <TextInput
            id="nc-phone"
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
        <Field label="Cumpleaños (opcional)" htmlFor="nc-bday">
          <BirthdayField id="nc-bday" value={birthday} onChange={setBirthday} />
        </Field>
        {shared.conflict && (
          <SharedPhoneNotice
            message={shared.conflict}
            loading={create.isPending && !!create.variables?.sharePhone}
            onConfirm={() => create.mutate({ name, phone, birthday: completeBirthday(birthday), sharePhone: true })}
          />
        )}
        <div className="flex gap-2">
          <Button
            variant="ghost"
            onClick={() => {
              setCreating(false)
              shared.reset()
            }}
          >
            Cancelar
          </Button>
          <Button
            className="flex-1"
            loading={create.isPending && !create.variables?.sharePhone}
            onClick={() => create.mutate({ name, phone, birthday: completeBirthday(birthday), sharePhone: false })}
          >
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

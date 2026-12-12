import { ChevronLeft, ChevronRight, Lock, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { rangesForDay } from '@shared/availability'
import { capitalize, dayToIso, formatLongDate, formatShortDate, formatTime } from '@shared/format'
import { holidayName } from '@shared/holidays'
import { addDays, addMonths, hhmmToMinutes, localDay, localMinutes, minutesToLabel, monthDays, startOfWeek, toIso, todayLocal, weekday } from '@shared/time'
import type { AppointmentSummary, TimeOff, TimeOffKind } from '@shared/types'
import { api } from '@/lib/api'
import { useAction, useBootstrap, useCalendar } from '@/lib/queries'
import { Button, cx, ErrorBox, Field, IconButton, Picker, Segmented, Sheet, Skeleton, TextInput } from '@/components/ui'
import { AgendaList } from './AgendaList'
import { AppointmentSheet } from './AppointmentSheet'
import { useNewAppointment } from './AppShell'
import { statusTone } from './status'

type Mode = 'list' | 'day' | 'week' | 'month'
const PX_PER_MIN = 1.1

export function Agenda() {
  const [mode, setMode] = useState<Mode>(() => (sessionStorage.getItem('agenda-mode') as Mode) || 'day')
  const [day, setDay] = useState(todayLocal())
  const [openId, setOpenId] = useState<string | null>(null)
  const [blockOpen, setBlockOpen] = useState(false)
  const setModeSaved = (m: Mode) => {
    sessionStorage.setItem('agenda-mode', m)
    setMode(m)
  }

  const range = useMemo(() => {
    if (mode === 'day' || mode === 'list') return { from: day, to: day }
    if (mode === 'week') return { from: startOfWeek(day), to: addDays(startOfWeek(day), 6) }
    const days = monthDays(day.slice(0, 7))
    return { from: days[0], to: days[days.length - 1] }
  }, [mode, day])
  const cal = useCalendar(range.from, range.to)

  const step = (n: number) => setDay(mode === 'day' ? addDays(day, n) : mode === 'week' ? addDays(day, 7 * n) : `${addMonths(day.slice(0, 7), n)}-01`)
  const title =
    mode === 'month'
      ? capitalize(new Intl.DateTimeFormat('es-CO', { month: 'long', year: 'numeric', timeZone: 'America/Bogota' }).format(new Date(dayToIso(`${day.slice(0, 7)}-15`))))
      : mode === 'week'
        ? `Semana del ${formatShortDate(dayToIso(range.from))}`
        : capitalize(formatLongDate(dayToIso(day)))

  return (
    <div className="flex flex-col gap-4">
      <header className="flex items-center justify-between gap-2">
        <h1 className="font-display text-4xl font-semibold">Agenda</h1>
        <Button variant="secondary" size="sm" icon={<Lock className="size-4" />} onClick={() => setBlockOpen(true)}>
          Bloquear tiempo
        </Button>
      </header>
      <div className="lg:max-w-md">
        <Segmented
          label="Vista"
          value={mode}
          onChange={setModeSaved}
          options={[
            { value: 'list', label: 'Lista' },
            { value: 'day', label: 'Día' },
            { value: 'week', label: 'Semana' },
            { value: 'month', label: 'Mes' },
          ]}
        />
      </div>
      {mode !== 'list' && (
        <div className="flex items-center justify-between gap-2">
          <IconButton label="Anterior" onClick={() => step(-1)}>
            <ChevronLeft className="size-5" />
          </IconButton>
          <div className="text-center">
            <p className="font-semibold">{title}</p>
            {mode === 'day' && holidayName(day) && <p className="text-xs text-wine">Festivo: {holidayName(day)}</p>}
          </div>
          <IconButton label="Siguiente" onClick={() => step(1)}>
            <ChevronRight className="size-5" />
          </IconButton>
        </div>
      )}
      {mode !== 'list' && day !== todayLocal() && (
        <button type="button" onClick={() => setDay(todayLocal())} className="-mt-2 self-center text-sm font-semibold text-wine underline">
          Volver a hoy
        </button>
      )}

      {mode === 'list' ? (
        <AgendaList onOpen={setOpenId} />
      ) : cal.isPending ? (
        <Skeleton className="h-[28rem]" />
      ) : cal.isError ? (
        <ErrorBox message="No se pudo cargar la agenda." onRetry={() => cal.refetch()} />
      ) : mode === 'day' ? (
        <DayView day={day} appointments={cal.data.appointments} timeOff={cal.data.timeOff} onOpen={setOpenId} />
      ) : mode === 'week' ? (
        <WeekView from={range.from} appointments={cal.data.appointments} timeOff={cal.data.timeOff} onOpen={setOpenId} />
      ) : (
        <MonthView
          month={day.slice(0, 7)}
          appointments={cal.data.appointments}
          onPick={d => {
            setDay(d)
            setModeSaved('day')
          }}
        />
      )}
      <AppointmentSheet id={openId} onClose={() => setOpenId(null)} />
      <BlockTimeSheet key={blockOpen ? day : 'closed'} open={blockOpen} onClose={() => setBlockOpen(false)} day={day} />
    </div>
  )
}

/** Hours shown on the timeline: working hours of those days, at least 8:00–18:00, plus anything booked outside. */
function useHourBounds(days: string[], appointments: AppointmentSummary[]) {
  const { data } = useBootstrap()
  let start = 8 * 60
  let end = 18 * 60
  for (const d of days) {
    if (!data) break
    for (const r of rangesForDay({ day: d, hours: data.hours, booking: data.settings.booking, holidayOverrides: data.holidayOverrides })) {
      start = Math.min(start, r.startMin)
      end = Math.max(end, r.endMin)
    }
  }
  for (const a of appointments) {
    start = Math.min(start, localMinutes(a.startsAt))
    end = Math.max(end, Math.min(24 * 60, localMinutes(a.endsAt) || 24 * 60))
  }
  return { start: Math.floor(start / 60) * 60, end: Math.ceil(end / 60) * 60 }
}

function Column({
  day,
  appointments,
  timeOff,
  bounds,
  onOpen,
  compact,
}: {
  day: string
  appointments: AppointmentSummary[]
  timeOff: TimeOff[]
  bounds: { start: number; end: number }
  onOpen: (id: string) => void
  compact?: boolean
}) {
  const { data } = useBootstrap()
  const newAppointment = useNewAppointment()
  const height = (bounds.end - bounds.start) * PX_PER_MIN
  const ranges = data ? rangesForDay({ day, hours: data.hours, booking: data.settings.booking, holidayOverrides: data.holidayOverrides }) : []
  const y = (min: number) => (min - bounds.start) * PX_PER_MIN
  const dayStart = toIso(day, 0)
  const dayEnd = toIso(addDays(day, 1), 0)
  const items = appointments.filter(a => a.startsAt >= dayStart && a.startsAt < dayEnd)
  const blocks = timeOff.filter(t => t.startsAt < dayEnd && t.endsAt > dayStart)
  const nowMin = day === todayLocal() ? localMinutes(Date.now()) : null

  return (
    <div
      className="relative flex-1 border-l border-nude/60"
      style={{ height }}
      onClick={e => {
        if (e.target !== e.currentTarget) return
        const rect = e.currentTarget.getBoundingClientRect()
        const min = bounds.start + Math.floor((e.clientY - rect.top) / PX_PER_MIN / 30) * 30
        newAppointment({ startsAt: toIso(day, min) })
      }}
    >
      {/* Closed time (outside working hours) */}
      <div className="pointer-events-none absolute inset-0 bg-ink/[0.035]" aria-hidden />
      {ranges.map(r => (
        <div key={r.id} className="pointer-events-none absolute inset-x-0 bg-surface" style={{ top: y(r.startMin), height: (r.endMin - r.startMin) * PX_PER_MIN }} aria-hidden />
      ))}
      {Array.from({ length: (bounds.end - bounds.start) / 60 }, (_, i) => (
        <div key={i} className="pointer-events-none absolute inset-x-0 border-t border-nude/50" style={{ top: i * 60 * PX_PER_MIN }} aria-hidden />
      ))}
      {blocks.map(b => {
        const s = b.startsAt < dayStart ? bounds.start : Math.max(bounds.start, localMinutes(b.startsAt))
        const e = b.endsAt >= dayEnd ? bounds.end : Math.min(bounds.end, localMinutes(b.endsAt))
        if (e <= s) return null
        return (
          <div
            key={b.id}
            className="pointer-events-none absolute inset-x-1 overflow-hidden rounded-xl bg-[repeating-linear-gradient(135deg,rgba(125,110,114,0.14)_0_6px,transparent_6px_12px)] px-2 py-1 text-xs text-muted"
            style={{ top: y(s), height: (e - s) * PX_PER_MIN }}
          >
            {b.note || 'Bloqueado'}
          </div>
        )
      })}
      {items.map(a => {
        const s = localMinutes(a.startsAt)
        const dur = a.services.reduce((sum, x) => sum + x.durationMin, 0)
        const tone = statusTone[a.status]
        return (
          <button
            key={a.id}
            type="button"
            onClick={() => onOpen(a.id)}
            className={cx('absolute inset-x-1 flex overflow-hidden rounded-xl text-left text-xs ring-1 ring-nude/70', tone.fill, (a.status === 'cancelled' || a.status === 'no_show') && 'opacity-55')}
            style={{ top: y(s) + 1, height: Math.max(26, dur * PX_PER_MIN - 2) }}
          >
            <span className={cx('w-1 shrink-0', tone.bar)} />
            <span className="min-w-0 px-1.5 py-1">
              <span className={cx('block truncate font-semibold', (a.status === 'cancelled' || a.status === 'no_show') && 'line-through')}>
                {compact ? a.clientName.split(' ')[0] : `${formatTime(a.startsAt)} · ${a.clientName}`}
              </span>
              {!compact && <span className="block truncate text-muted">{a.services.map(x => x.name).join(' + ')}</span>}
            </span>
          </button>
        )
      })}
      {nowMin != null && nowMin >= bounds.start && nowMin <= bounds.end && (
        <div className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-wine" style={{ top: y(nowMin) }} aria-label="Ahora" />
      )}
    </div>
  )
}

function HourGutter({ bounds }: { bounds: { start: number; end: number } }) {
  return (
    <div className="relative w-12 shrink-0" style={{ height: (bounds.end - bounds.start) * PX_PER_MIN }} aria-hidden>
      {Array.from({ length: (bounds.end - bounds.start) / 60 }, (_, i) => (
        <span key={i} className="absolute right-2 -translate-y-1/2 text-[11px] text-muted" style={{ top: i * 60 * PX_PER_MIN }}>
          {i === 0 ? '' : minutesToLabel(bounds.start + i * 60).replace(':00', '')}
        </span>
      ))}
    </div>
  )
}

function DayView({ day, appointments, timeOff, onOpen }: { day: string; appointments: AppointmentSummary[]; timeOff: TimeOff[]; onOpen: (id: string) => void }) {
  const bounds = useHourBounds([day], appointments)
  return (
    <div className="rounded-card bg-surface p-2 ring-1 ring-nude/60">
      <div className="flex">
        <HourGutter bounds={bounds} />
        <Column day={day} appointments={appointments} timeOff={timeOff} bounds={bounds} onOpen={onOpen} />
      </div>
      <p className="px-2 pt-2 text-center text-xs text-muted">Toca un espacio vacío para agendar a esa hora.</p>
    </div>
  )
}

function WeekView({ from, appointments, timeOff, onOpen }: { from: string; appointments: AppointmentSummary[]; timeOff: TimeOff[]; onOpen: (id: string) => void }) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i))
  const bounds = useHourBounds(days, appointments)
  return (
    <div className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
      <div className="min-w-[640px] rounded-card bg-surface p-2 ring-1 ring-nude/60">
        <div className="flex pb-2 pl-12">
          {days.map(d => {
            const [wd, n] = formatShortDate(dayToIso(d)).split(' ')
            return (
              <div key={d} className={cx('flex-1 text-center text-xs', d === todayLocal() ? 'font-bold text-wine' : 'text-muted')}>
                {wd} <span className="block text-base font-semibold text-ink">{n}</span>
              </div>
            )
          })}
        </div>
        <div className="flex">
          <HourGutter bounds={bounds} />
          {days.map(d => (
            <Column key={d} day={d} appointments={appointments} timeOff={timeOff} bounds={bounds} onOpen={onOpen} compact />
          ))}
        </div>
      </div>
    </div>
  )
}

function MonthView({ month, appointments, onPick }: { month: string; appointments: AppointmentSummary[]; onPick: (day: string) => void }) {
  const days = monthDays(month)
  const lead = (weekday(days[0]) + 6) % 7
  const today = todayLocal()
  const count = (d: string) => appointments.filter(a => localDay(a.startsAt) === d && a.status !== 'cancelled').length
  return (
    <div className="rounded-card bg-surface p-3 ring-1 ring-nude/60">
      <div className="grid grid-cols-7 pb-2 text-center text-xs font-semibold text-muted">
        {['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d, i) => (
          <span key={i}>{d}</span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: lead }, (_, i) => (
          <span key={`e${i}`} />
        ))}
        {days.map(d => {
          const n = count(d)
          const holiday = holidayName(d)
          return (
            <button
              key={d}
              type="button"
              onClick={() => onPick(d)}
              aria-label={`${formatLongDate(dayToIso(d))}: ${n} citas${holiday ? `, festivo ${holiday}` : ''}`}
              className={cx(
                'flex aspect-square flex-col items-center justify-center gap-1 rounded-xl text-sm',
                d === today ? 'bg-wine text-white' : 'hover:bg-blush',
                d < today && d !== today && 'text-muted',
              )}
            >
              <span className={cx('font-semibold', holiday && d !== today && 'text-wine')}>{Number(d.slice(8))}</span>
              <span className="flex h-1.5 gap-0.5">
                {Array.from({ length: Math.min(n, 4) }, (_, i) => (
                  <span key={i} className={cx('size-1.5 rounded-full', d === today ? 'bg-white' : 'bg-wine')} />
                ))}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

const kindOptions: { value: TimeOffKind; label: string }[] = [
  { value: 'block', label: 'Bloqueo' },
  { value: 'lunch', label: 'Almuerzo' },
  { value: 'personal', label: 'Cita personal o diligencia' },
  { value: 'day_off', label: 'Día libre' },
  { value: 'vacation', label: 'Vacaciones' },
]

function BlockTimeSheet({ open, onClose, day }: { open: boolean; onClose: () => void; day: string }) {
  const [kind, setKind] = useState<TimeOffKind>('block')
  const [fromDay, setFromDay] = useState(day)
  const [toDay, setToDay] = useState(day)
  const [fromTime, setFromTime] = useState('12:00')
  const [toTime, setToTime] = useState('13:00')
  const [note, setNote] = useState('')
  const allDay = kind === 'day_off' || kind === 'vacation'
  const cal = useCalendar(day, addDays(day, 30))
  const save = useAction(
    () => {
      const s = allDay ? toIso(fromDay, 0) : toIso(fromDay, hhmmToMinutes(fromTime) ?? 0)
      const e = allDay ? toIso(addDays(toDay, 1), 0) : toIso(fromDay, hhmmToMinutes(toTime) ?? 0)
      return api('admin/time-off', { body: { startsAt: s, endsAt: e, kind, note: note || kindOptions.find(k => k.value === kind)?.label } })
    },
    { success: 'Tiempo bloqueado: nadie podrá reservar ahí', onSuccess: onClose },
  )
  const remove = useAction((id: string) => api(`admin/time-off/${id}`, { method: 'DELETE' }), { success: 'Bloqueo quitado' })
  return (
    <Sheet open={open} onClose={onClose} title="Bloquear tiempo">
      <div className="flex flex-col gap-4">
        <Field label="Tipo" htmlFor="block-kind">
          <Picker id="block-kind" label="Tipo de bloqueo" value={kind} onChange={setKind} options={kindOptions} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={allDay ? 'Desde' : 'Día'} htmlFor="block-from">
            <TextInput id="block-from" type="date" value={fromDay} onChange={e => setFromDay(e.target.value)} />
          </Field>
          {allDay && (
            <Field label="Hasta" htmlFor="block-to">
              <TextInput id="block-to" type="date" value={toDay} min={fromDay} onChange={e => setToDay(e.target.value)} />
            </Field>
          )}
        </div>
        {!allDay && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="De" htmlFor="block-ft">
              <TextInput id="block-ft" type="time" value={fromTime} onChange={e => setFromTime(e.target.value)} />
            </Field>
            <Field label="A" htmlFor="block-tt">
              <TextInput id="block-tt" type="time" value={toTime} onChange={e => setToTime(e.target.value)} />
            </Field>
          </div>
        )}
        <Field label="Nota (opcional)" htmlFor="block-note">
          <TextInput id="block-note" value={note} onChange={e => setNote(e.target.value)} placeholder="Ej.: médico" />
        </Field>
        <Button size="lg" loading={save.isPending} onClick={() => save.mutate(undefined)}>
          Bloquear
        </Button>

        {!!cal.data?.timeOff.length && (
          <div className="mt-2">
            <p className="mb-2 text-sm font-semibold text-muted">Próximos bloqueos</p>
            <ul className="flex flex-col gap-2">
              {cal.data.timeOff.map(t => (
                <li key={t.id} className="flex items-center justify-between gap-2 rounded-2xl bg-surface px-4 py-2 ring-1 ring-nude">
                  <span className="text-sm">
                    <strong>{t.note || 'Bloqueo'}</strong>
                    <span className="block text-muted">
                      {formatShortDate(t.startsAt)} {formatTime(t.startsAt)} → {formatShortDate(t.endsAt)} {formatTime(t.endsAt)}
                    </span>
                  </span>
                  <IconButton label="Quitar bloqueo" disabled={remove.isPending} onClick={() => remove.mutate(t.id)}>
                    {remove.isPending && remove.variables === t.id ? (
                      <span className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent" />
                    ) : (
                      <Trash2 className="size-4 text-danger" />
                    )}
                  </IconButton>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Sheet>
  )
}

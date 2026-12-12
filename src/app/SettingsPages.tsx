import { useQueryClient } from '@tanstack/react-query'
import { Download, LogOut, Plus, Share, SquarePlus, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { mapEmbedUrl, mapQuery } from '@shared/maps'
import { colombianHolidays } from '@shared/holidays'
import { formatShortDate, dayToIso } from '@shared/format'
import { messageLabels, defaultMessages } from '@shared/settings'
import { messageVariables, renderMessage } from '@shared/messages'
import { hhmmToMinutes, minutesToHHMM, todayLocal } from '@shared/time'
import type { DepositSeason, MessageKey, Settings } from '@shared/types'
import { api, errorMessage } from '@/lib/api'
import { keys, useAction, useBootstrap, useSaveSetting } from '@/lib/queries'
import { useToast } from '@/components/toast'
import { Button, Card, cx, ErrorBox, Field, IconButton, MoneyInput, Picker, SectionTitle, Segmented, SkeletonList, TextArea, TextInput, Toggle } from '@/components/ui'
import { SubPage } from './More'

const weekdays = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
const weekOrder = [1, 2, 3, 4, 5, 6, 0]

/** Renders children only once bootstrap data is loaded. */
function WithSettings({ children }: { children: (s: Settings) => React.ReactNode }) {
  const { data, isPending, isError, refetch } = useBootstrap()
  if (isPending) return <SkeletonList rows={4} />
  if (isError) return <ErrorBox message="No se pudo cargar." onRetry={() => refetch()} />
  return <>{children(data.settings)}</>
}

// ---------------------------------------------------------------- hours & holidays

export function HoursPage() {
  const { data, isPending } = useBootstrap()
  return (
    <SubPage title="Horario y festivos" intro="Tus clientas solo ven horas libres dentro de este horario.">
      {isPending || !data ? <SkeletonList rows={7} /> : <HoursEditor initial={data.hours.map(h => ({ weekday: h.weekday, start: minutesToHHMM(h.startMin), end: minutesToHHMM(h.endMin) }))} />}
      {data && <Holidays />}
    </SubPage>
  )
}

type RangeDraft = { weekday: number; start: string; end: string }

function HoursEditor({ initial }: { initial: RangeDraft[] }) {
  const [ranges, setRanges] = useState(initial)
  const save = useAction(
    () =>
      api('admin/hours', {
        method: 'PUT',
        body: { ranges: ranges.map(r => ({ weekday: r.weekday, startMin: hhmmToMinutes(r.start) ?? -1, endMin: hhmmToMinutes(r.end) ?? -1 })) },
      }),
    { success: 'Horario guardado', invalidate: [keys.bootstrap, ['slots']] },
  )
  const update = (i: number, patch: Partial<RangeDraft>) => setRanges(rs => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  return (
    <div className="flex flex-col gap-3">
      {weekOrder.map(wd => {
        const list = ranges.map((r, i) => ({ r, i })).filter(x => x.r.weekday === wd)
        return (
          <Card key={wd} className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <p className="font-semibold">{weekdays[wd]}</p>
              {!list.length && <span className="text-sm text-muted">Cerrado</span>}
            </div>
            {list.map(({ r, i }) => (
              <div key={i} className="flex items-center gap-2">
                <TextInput type="time" aria-label={`${weekdays[wd]}: entrada`} value={r.start} onChange={e => update(i, { start: e.target.value })} className="h-11" />
                <span className="text-muted">a</span>
                <TextInput type="time" aria-label={`${weekdays[wd]}: salida`} value={r.end} onChange={e => update(i, { end: e.target.value })} className="h-11" />
                <IconButton label="Quitar rango" onClick={() => setRanges(rs => rs.filter((_, j) => j !== i))}>
                  <Trash2 className="size-4 text-muted" />
                </IconButton>
              </div>
            ))}
            <button type="button" className="flex items-center gap-1 self-start text-sm font-semibold text-wine" onClick={() => setRanges(rs => [...rs, { weekday: wd, start: list.length ? '14:00' : '08:00', end: list.length ? '18:00' : '12:00' }])}>
              <Plus className="size-4" /> {list.length ? 'Agregar otro rango (ej. después del almuerzo)' : 'Abrir este día'}
            </button>
          </Card>
        )
      })}
      <Button size="lg" loading={save.isPending} onClick={() => save.mutate(undefined)}>
        Guardar horario
      </Button>
    </div>
  )
}

function Holidays() {
  const { data } = useBootstrap()
  const today = todayLocal()
  const year = Number(today.slice(0, 4))
  const list = [...colombianHolidays(year), ...colombianHolidays(year + 1)].filter(([d]) => d >= today).slice(0, 12)
  const saveRule = useSaveSetting('booking')
  const toggle = useAction(({ day, works }: { day: string; works: boolean | null }) => api(`admin/holidays/${day}`, { method: 'PUT', body: { works } }), { invalidate: [keys.bootstrap, ['slots']] })
  if (!data) return null
  const general = data.settings.booking.workOnHolidays
  return (
    <section>
      <SectionTitle>Festivos de Colombia</SectionTitle>
      <Card className="flex flex-col gap-2">
        <Toggle checked={general} loading={saveRule.isPending} onChange={v => saveRule.mutate({ workOnHolidays: v })} label="Trabajo los festivos" description="Puedes cambiarlo para cada festivo abajo." />
        <ul className="flex flex-col divide-y divide-nude/60">
          {list.map(([d, name]) => {
            const works = data.holidayOverrides[d] ?? general
            const loading = toggle.isPending && toggle.variables?.day === d
            return (
              <li key={d} className="py-1">
                <Toggle checked={works} loading={loading} disabled={toggle.isPending} onChange={v => toggle.mutate({ day: d, works: v === general ? null : v })} label={name} description={formatShortDate(dayToIso(d))} />
              </li>
            )
          })}
        </ul>
      </Card>
    </section>
  )
}

// ---------------------------------------------------------------- booking rules

export function BookingPage() {
  return (
    <SubPage title="Reglas de reserva">
      <WithSettings>{s => <BookingForm s={s} />}</WithSettings>
    </SubPage>
  )
}

function NumberField({ label, hint, value, onChange, id }: { label: string; hint?: string; value: number; onChange: (n: number) => void; id: string }) {
  return (
    <Field label={label} hint={hint} htmlFor={id}>
      <TextInput id={id} inputMode="numeric" value={String(value)} onChange={e => onChange(Number(e.target.value.replace(/\D/g, '').slice(0, 4)) || 0)} />
    </Field>
  )
}

function BookingForm({ s }: { s: Settings }) {
  const [b, setB] = useState(s.booking)
  const [policies, setPolicies] = useState(s.policies.text)
  const save = useSaveSetting('booking')
  const savePolicies = useSaveSetting('policies')
  const set = (patch: Partial<typeof b>) => setB(x => ({ ...x, ...patch }))
  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col gap-4">
        <Field label="Horas cada cuánto" htmlFor="bk-step" hint="Ej.: cada 30 min muestra 8:00, 8:30, 9:00…">
          <Picker
            id="bk-step"
            label="Intervalo de horas"
            value={String(b.slotStepMin)}
            onChange={v => set({ slotStepMin: Number(v) })}
            options={['15', '20', '30', '45', '60'].map(v => ({ value: v, label: `Cada ${v} minutos` }))}
          />
        </Field>
        <NumberField id="bk-buffer" label="Minutos de limpieza entre citas" value={b.bufferMin} onChange={v => set({ bufferMin: v })} hint="Tiempo para organizar antes de la siguiente clienta." />
        <NumberField id="bk-notice" label="Anticipación mínima (horas)" value={b.minNoticeHours} onChange={v => set({ minNoticeHours: v })} hint="No dejar reservar con menos de esto." />
        <NumberField id="bk-ahead" label="Hasta cuántos días adelante" value={b.maxDaysAhead} onChange={v => set({ maxDaysAhead: v })} />
        <NumberField id="bk-cancel" label="La clienta puede cancelar hasta (horas antes)" value={b.clientCancelHours} onChange={v => set({ clientCancelHours: v })} />
        <NumberField id="bk-pending" label="Máximo de citas por confirmar por número" value={b.maxPendingPerPhone} onChange={v => set({ maxPendingPerPhone: v })} hint="Evita que alguien llene la agenda." />
        <Button loading={save.isPending} onClick={() => save.mutate(b)}>
          Guardar reglas
        </Button>
      </Card>
      <Card className="flex flex-col gap-3">
        <Field label="Políticas (se ven en tu página)" htmlFor="bk-policies" hint="Puntualidad, cancelaciones, abonos…">
          <TextArea id="bk-policies" value={policies} onChange={e => setPolicies(e.target.value)} className="min-h-32" />
        </Field>
        <Button variant="secondary" loading={savePolicies.isPending} onClick={() => savePolicies.mutate({ text: policies })}>
          Guardar políticas
        </Button>
      </Card>
    </div>
  )
}

// ---------------------------------------------------------------- deposits

export function DepositsPage() {
  return (
    <SubPage title="Abonos" intro="Decide cuándo pedir abono para separar la cita. Sin pasarela de pagos: la clienta te transfiere y tú lo confirmas.">
      <WithSettings>{s => <DepositsForm s={s} />}</WithSettings>
    </SubPage>
  )
}

function DepositsForm({ s }: { s: Settings }) {
  const [d, setD] = useState(s.deposits)
  const save = useSaveSetting('deposits')
  const set = (patch: Partial<typeof d>) => setD(x => ({ ...x, ...patch }))
  const [season, setSeason] = useState<DepositSeason>({ from: todayLocal(), to: todayLocal(), label: 'Temporada alta' })
  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col gap-4">
        <Toggle checked={d.enabled} onChange={v => set({ enabled: v })} label="Pedir abono siempre" description="Para todas las citas, salvo clientas de confianza." />
        <Segmented
          label="Tipo de abono"
          value={d.mode}
          onChange={v => set({ mode: v })}
          options={[
            { value: 'fixed', label: 'Valor fijo' },
            { value: 'percent', label: 'Porcentaje' },
          ]}
        />
        {d.mode === 'fixed' ? (
          <Field label="Valor del abono" htmlFor="dp-value">
            <MoneyInput id="dp-value" value={d.value} onChange={v => set({ value: v ?? 0 })} />
          </Field>
        ) : (
          <Field label="Porcentaje del total" htmlFor="dp-pct" hint="Se redondea a miles.">
            <TextInput id="dp-pct" inputMode="numeric" value={String(d.value)} onChange={e => set({ value: Math.min(100, Number(e.target.value.replace(/\D/g, '')) || 0) })} />
          </Field>
        )}
        <Field label="Pedir abono automático después de… inasistencias" htmlFor="dp-auto" hint="Vacío = apagado. Ej.: 1 (si no vino una vez, la próxima paga abono).">
          <TextInput
            id="dp-auto"
            inputMode="numeric"
            value={d.autoAlwaysAfterNoShows == null ? '' : String(d.autoAlwaysAfterNoShows)}
            onChange={e => set({ autoAlwaysAfterNoShows: e.target.value ? Number(e.target.value.replace(/\D/g, '')) || null : null })}
          />
        </Field>
        <Field label="Nota para el pago (opcional)" htmlFor="dp-pay" hint="Tus cuentas y QR se ponen en Más → Cuentas de pago. Aquí solo una nota extra, ej.: “Envía el comprobante por WhatsApp”.">
          <TextArea id="dp-pay" value={d.paymentInstructions ?? ''} onChange={e => set({ paymentInstructions: e.target.value || null })} />
        </Field>
      </Card>

      <section>
        <SectionTitle>Temporadas con abono</SectionTitle>
        <Card className="flex flex-col gap-3">
          {d.seasons.map((x, i) => (
            <div key={i} className="flex items-center justify-between gap-2 rounded-2xl bg-blush px-4 py-2">
              <span className="text-sm">
                <strong>{x.label}</strong>
                <span className="block text-muted">
                  {formatShortDate(dayToIso(x.from))} → {formatShortDate(dayToIso(x.to))}
                </span>
              </span>
              <IconButton label="Quitar temporada" onClick={() => set({ seasons: d.seasons.filter((_, j) => j !== i) })}>
                <Trash2 className="size-4 text-muted" />
              </IconButton>
            </div>
          ))}
          <Field label="Nombre" htmlFor="ss-label">
            <TextInput id="ss-label" value={season.label} onChange={e => setSeason({ ...season, label: e.target.value })} />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Desde" htmlFor="ss-from">
              <TextInput id="ss-from" type="date" value={season.from} onChange={e => setSeason({ ...season, from: e.target.value })} />
            </Field>
            <Field label="Hasta" htmlFor="ss-to">
              <TextInput id="ss-to" type="date" value={season.to} onChange={e => setSeason({ ...season, to: e.target.value })} />
            </Field>
          </div>
          <Button variant="secondary" icon={<Plus className="size-4" />} disabled={!season.label || season.to < season.from} onClick={() => set({ seasons: [...d.seasons, season] })}>
            Agregar temporada
          </Button>
        </Card>
      </section>
      <Button size="lg" loading={save.isPending} onClick={() => save.mutate(d)}>
        Guardar abonos
      </Button>
    </div>
  )
}

// ---------------------------------------------------------------- messages

export function MessagesPage() {
  return (
    <SubPage title="Mensajes de WhatsApp" intro="Así salen los mensajes cuando tocas un botón verde. Las palabras entre llaves se llenan solas.">
      <WithSettings>{s => <MessagesForm s={s} />}</WithSettings>
    </SubPage>
  )
}

function MessagesForm({ s }: { s: Settings }) {
  const [m, setM] = useState(s.messages)
  const [key, setKey] = useState<MessageKey>('confirm')
  const save = useSaveSetting('messages')
  const preview = renderMessage(m[key], {
    origin: location.origin,
    business: s.business,
    deposits: s.deposits,
    payments: s.payments.accounts,
    clientName: 'Laura Gómez',
    appointment: {
      startsAt: new Date(Date.now() + 864e5).toISOString().slice(0, 11) + '15:00:00.000Z',
      services: [{ serviceId: null, name: 'Semipermanente con base rubber', kind: 'service', price: 50000, durationMin: 75 }],
      expectedTotal: 50000,
      depositAmount: 20000,
      publicToken: 'ejemplo',
    },
  })
  return (
    <div className="flex flex-col gap-4">
      <Picker label="Mensaje" value={key} onChange={setKey} options={(Object.keys(messageLabels) as MessageKey[]).map(k => ({ value: k, label: messageLabels[k] }))} />
      <TextArea aria-label={messageLabels[key]} value={m[key]} onChange={e => setM({ ...m, [key]: e.target.value })} className="min-h-40" />
      <div className="flex flex-wrap gap-1.5">
        {Object.entries(messageVariables).map(([v, label]) => (
          <button key={v} type="button" title={label} onClick={() => setM({ ...m, [key]: `${m[key]}{${v}}` })} className="rounded-full bg-blush px-2.5 py-1 text-xs font-semibold text-wine">
            {`{${v}}`}
          </button>
        ))}
      </div>
      <div>
        <p className="mb-1 text-sm font-semibold text-muted">Vista previa</p>
        <div className="rounded-2xl rounded-tl-sm bg-[#dcf8c6] px-4 py-3 text-[15px] whitespace-pre-line text-ink shadow-sm">{preview.text}</div>
        {preview.missing.length > 0 && <p className="mt-1 text-sm text-danger">Falta completar: {preview.missing.join(', ')}</p>}
      </div>
      <div className="flex gap-2">
        <Button variant="ghost" onClick={() => setM({ ...m, [key]: defaultMessages[key] })}>
          Restaurar
        </Button>
        <Button className="flex-1" loading={save.isPending} onClick={() => save.mutate(m)}>
          Guardar mensajes
        </Button>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- loyalty & goals

export function LoyaltyPage() {
  return (
    <SubPage title="Fidelidad y metas">
      <WithSettings>{s => <LoyaltyForm s={s} />}</WithSettings>
    </SubPage>
  )
}

function LoyaltyForm({ s }: { s: Settings }) {
  const [l, setL] = useState(s.loyalty)
  const [goal, setGoal] = useState<number | null>(s.goals.monthlyIncome)
  const save = useSaveSetting('loyalty')
  const saveGoal = useSaveSetting('goals')
  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col gap-4">
        <Toggle checked={l.enabled} onChange={v => setL({ ...l, enabled: v })} label="Premio por fidelidad" description="Te avisa al cobrar cuando a una clienta le toca su premio." />
        <Field label="Cada cuántas citas" htmlFor="ly-n">
          <TextInput id="ly-n" inputMode="numeric" value={String(l.everyN)} onChange={e => setL({ ...l, everyN: Number(e.target.value.replace(/\D/g, '')) || 1 })} />
        </Field>
        <Segmented
          label="Tipo de premio"
          value={l.rewardType}
          onChange={v => setL({ ...l, rewardType: v })}
          options={[
            { value: 'percent', label: 'Porcentaje' },
            { value: 'fixed', label: 'Valor fijo' },
          ]}
        />
        {l.rewardType === 'percent' ? (
          <Field label="Descuento (%)" htmlFor="ly-pct">
            <TextInput id="ly-pct" inputMode="numeric" value={String(l.rewardValue)} onChange={e => setL({ ...l, rewardValue: Math.min(100, Number(e.target.value.replace(/\D/g, '')) || 0) })} />
          </Field>
        ) : (
          <Field label="Descuento ($)" htmlFor="ly-fixed">
            <MoneyInput id="ly-fixed" value={l.rewardValue} onChange={v => setL({ ...l, rewardValue: v ?? 0 })} />
          </Field>
        )}
        <Button loading={save.isPending} onClick={() => save.mutate(l)}>
          Guardar fidelidad
        </Button>
      </Card>
      <Card className="flex flex-col gap-3">
        <Field label="Meta de ingresos del mes" htmlFor="goal" hint="Se ve como barra en Dinero.">
          <MoneyInput id="goal" value={goal} onChange={setGoal} />
        </Field>
        <Button variant="secondary" loading={saveGoal.isPending} onClick={() => saveGoal.mutate({ monthlyIncome: goal })}>
          Guardar meta
        </Button>
      </Card>
    </div>
  )
}

// ---------------------------------------------------------------- business

export function BusinessPage() {
  return (
    <SubPage title="Mi negocio" intro="Estos datos salen en tu página de reservas y en los mensajes.">
      <WithSettings>{s => <BusinessForm s={s} />}</WithSettings>
    </SubPage>
  )
}

function BusinessForm({ s }: { s: Settings }) {
  const [b, setB] = useState(s.business)
  const save = useSaveSetting('business')
  const set = (patch: Partial<typeof b>) => setB(x => ({ ...x, ...patch }))
  return (
    <Card className="flex flex-col gap-4">
      <Field label="Nombre" htmlFor="bz-name">
        <TextInput id="bz-name" value={b.name} onChange={e => set({ name: e.target.value })} />
      </Field>
      <Field label="Frase" htmlFor="bz-tag">
        <TextInput id="bz-tag" value={b.tagline} onChange={e => set({ tagline: e.target.value })} />
      </Field>
      <Field label="WhatsApp del negocio" htmlFor="bz-wa">
        <TextInput id="bz-wa" type="tel" inputMode="tel" value={b.whatsapp} onChange={e => set({ whatsapp: e.target.value })} />
      </Field>
      <Field label="Instagram (sin @)" htmlFor="bz-ig">
        <TextInput id="bz-ig" value={b.instagram} onChange={e => set({ instagram: e.target.value.replace('@', '') })} />
      </Field>
      <Field label="Ciudad" htmlFor="bz-city">
        <TextInput id="bz-city" value={b.city} onChange={e => set({ city: e.target.value })} />
      </Field>
      <Field label="Dirección del estudio" htmlFor="bz-addr" hint="Se muestra escrita en tu página, junto al mapa. Ej.: Calle 20 # 15-30, barrio La Castellana.">
        <TextInput id="bz-addr" value={b.address ?? ''} onChange={e => set({ address: e.target.value || null })} placeholder="Calle 20 # 15-30, barrio…" />
      </Field>
      <Field
        label="Punto exacto en el mapa"
        htmlFor="bz-coords"
        hint="En Google Maps deja el dedo presionado sobre tu casa: arriba salen dos números. Cópialos y pégalos aquí."
      >
        <TextInput id="bz-coords" inputMode="text" value={b.coords ?? ''} onChange={e => set({ coords: e.target.value || null })} placeholder="4.5440001, -75.6914083" autoComplete="off" />
      </Field>
      <Field label="Cómo encontrar la puerta (opcional)" htmlFor="bz-dir" hint="Lo ven las clientas debajo de la dirección.">
        <TextArea id="bz-dir" rows={2} value={b.directions ?? ''} onChange={e => set({ directions: e.target.value || null })} placeholder="Ej.: casa esquinera de rejas blancas, segundo piso, timbre 2" />
      </Field>
      <Field label="Link de Google Maps (opcional)" htmlFor="bz-maps" hint="Si lo pegas, el botón “Google Maps” abre ese link (Compartir → Copiar enlace).">
        <TextInput id="bz-maps" type="url" inputMode="url" value={b.mapsUrl ?? ''} onChange={e => set({ mapsUrl: e.target.value.trim() || null })} placeholder="https://maps.app.goo.gl/…" />
      </Field>
      {mapQuery(b) && <MapPreview query={mapQuery(b)!} />}
      <Field label="Link de reseñas de Google (opcional)" htmlFor="bz-review">
        <TextInput id="bz-review" type="url" value={b.googleReviewUrl ?? ''} onChange={e => set({ googleReviewUrl: e.target.value || null })} />
      </Field>
      <Button loading={save.isPending} onClick={() => save.mutate(b)}>
        Guardar
      </Button>
    </Card>
  )
}

function MapPreview({ query }: { query: string }) {
  // Wait until she stops typing before reloading the map.
  const [debounced, setDebounced] = useState(query)
  useEffect(() => {
    const t = setTimeout(() => setDebounced(query), 700)
    return () => clearTimeout(t)
  }, [query])
  return (
    <div>
      <p className="mb-1.5 text-sm font-semibold">Así se ve en tu página</p>
      <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-blush ring-1 ring-nude/60">
        <iframe title="Vista previa del mapa" src={mapEmbedUrl(debounced)} loading="lazy" className="absolute inset-0 size-full border-0" />
      </div>
      <p className="mt-1.5 text-xs text-muted">Si el pin no cae en tu casa, corrige el punto exacto con las coordenadas.</p>
    </div>
  )
}

// ---------------------------------------------------------------- install

export function InstallPage() {
  const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone
  return (
    <SubPage title="Instalar en el celular" intro="Así la abres como una app, sin buscarla en el navegador.">
      {standalone ? (
        <Card className="!bg-sage/15">✅ Ya la tienes instalada.</Card>
      ) : (
        <ol className="flex flex-col gap-3">
          {[
            <>
              Abre esta página en <strong>Safari</strong> (en iPhone tiene que ser Safari).
            </>,
            <>
              Toca el botón <strong>Compartir</strong> <Share className="inline size-4" /> (abajo en el centro).
            </>,
            <>
              Baja y toca <strong>Agregar a inicio</strong> <SquarePlus className="inline size-4" />.
            </>,
            <>
              Toca <strong>Agregar</strong>. Te queda el ícono “Tatiana Arias” en la pantalla de inicio.
            </>,
          ].map((step, i) => (
            <li key={i} className="flex gap-3 rounded-card bg-surface p-4 ring-1 ring-nude/60">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-wine font-semibold text-white">{i + 1}</span>
              <span className="pt-1">{step}</span>
            </li>
          ))}
        </ol>
      )}
    </SubPage>
  )
}

// ---------------------------------------------------------------- account

export function AccountPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [loggingOut, setLoggingOut] = useState(false)
  const change = useAction(() => api('auth/password', { body: { current, next } }), {
    success: 'Contraseña cambiada. Se cerró la sesión en otros equipos.',
    invalidate: [],
    onSuccess: () => {
      setCurrent('')
      setNext('')
    },
  })
  async function logout() {
    setLoggingOut(true)
    try {
      await api('auth/logout', { body: {} })
      qc.clear()
      await qc.invalidateQueries({ queryKey: keys.auth })
    } catch (e) {
      toast(errorMessage(e), 'error')
      setLoggingOut(false)
    }
  }
  return (
    <SubPage title="Cuenta">
      <Card className="flex flex-col gap-3">
        <p className="font-semibold">Cambiar contraseña</p>
        <TextInput type="password" autoComplete="current-password" placeholder="Contraseña actual" aria-label="Contraseña actual" value={current} onChange={e => setCurrent(e.target.value)} />
        <TextInput type="password" autoComplete="new-password" placeholder="Nueva contraseña (8 o más)" aria-label="Nueva contraseña" value={next} onChange={e => setNext(e.target.value)} />
        <Button variant="secondary" disabled={!current || next.length < 8} loading={change.isPending} onClick={() => change.mutate(undefined)}>
          Cambiar contraseña
        </Button>
      </Card>
      <Card className="flex flex-col gap-2">
        <p className="font-semibold">Copia de seguridad</p>
        <p className="text-sm text-muted">Descarga todos tus datos (clientas, citas, pagos). Guárdala de vez en cuando en tu correo o Drive.</p>
        <a href="/api/admin/backup" className={cx('inline-flex h-11 items-center justify-center gap-2 rounded-full bg-surface px-4 font-semibold ring-1 ring-nude')}>
          <Download className="size-4" /> Descargar copia
        </a>
      </Card>
      <Button variant="danger" icon={<LogOut className="size-4" />} loading={loggingOut} onClick={logout}>
        Cerrar sesión
      </Button>
    </SubPage>
  )
}

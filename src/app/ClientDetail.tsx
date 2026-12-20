import { Link, useParams } from '@tanstack/react-router'
import { ArrowLeft, CalendarPlus, Pencil } from 'lucide-react'
import { useState } from 'react'
import { capitalize, formatLongDate, formatMoney, formatTime } from '@shared/format'
import { formatPhone, isSharedPhone } from '@shared/phone'
import { addDays, daysBetween, localDay, todayLocal } from '@shared/time'
import type { ClientDetail as Detail, DepositRule } from '@shared/types'
import { api } from '@/lib/api'
import { useAction, useBootstrap, useClient } from '@/lib/queries'
import { WhatsAppButton } from '@/lib/whatsapp'
import { Button, Card, ErrorBox, Field, Picker, SectionTitle, Sheet, Skeleton, SkeletonList, TextArea, TextInput } from '@/components/ui'
import { AppointmentCard } from './AppointmentCard'
import { BirthdayField, completeBirthday } from '@/components/BirthdayField'
import { SharedPhoneNotice, useSharedPhone } from '@/components/SharedPhone'
import { photoUrl } from '@shared/media'
import { Thumb } from '@/components/photos'
import { AppointmentSheet } from './AppointmentSheet'
import { useNewAppointment } from './AppShell'
import { ClientOptions } from './ClientCleanup'

const months = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']
const birthdayLabel = (b: string) => `${Number(b.slice(3))} de ${months[Number(b.slice(0, 2)) - 1].toLowerCase()}`

export function ClientDetail() {
  const { id } = useParams({ from: '/app/clientas/$id' })
  const { data: c, isPending, isError, refetch } = useClient(id)
  const boot = useBootstrap()
  const newAppointment = useNewAppointment()
  const [openId, setOpenId] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)

  if (isPending)
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-10 w-40" />
        <Skeleton className="h-28" />
        <SkeletonList rows={3} />
      </div>
    )
  if (isError || !c) return <ErrorBox message="No se pudo cargar la clienta." onRetry={() => refetch()} />

  const today = todayLocal()
  const upcoming = c.appointments.filter(a => ['pending', 'confirmed', 'arrived'].includes(a.status) && localDay(a.startsAt) >= today).reverse()
  const past = c.appointments.filter(a => !upcoming.includes(a))
  const loyalty = boot.data?.settings.loyalty
  const sinceLast = c.lastVisit ? daysBetween(localDay(c.lastVisit), today) : null

  // Suggested retouch from the last completed visit.
  const last = c.appointments.find(a => a.status === 'completed')
  const retouchDays = last ? Math.max(0, ...last.services.map(s => boot.data?.services.find(x => x.id === s.serviceId)?.retouchDays ?? 0)) : 0
  const retouchDay = last && retouchDays ? addDays(localDay(last.startsAt), retouchDays) : null

  return (
    <div className="flex flex-col gap-5">
      <Link to="/app/clientas" className="flex items-center gap-1 text-sm font-semibold text-wine">
        <ArrowLeft className="size-4" /> Clientas
      </Link>
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-4xl leading-tight font-semibold">{c.name}</h1>
          <p className="text-muted">
            {formatPhone(c.phone)}
            {isSharedPhone(c.phone) && <span className="text-sm"> · WhatsApp compartido</span>}
          </p>
          {c.birthday && <p className="text-sm text-muted">🎂 {birthdayLabel(c.birthday)}</p>}
        </div>
        <Button size="sm" variant="secondary" icon={<Pencil className="size-4" />} onClick={() => setEditing(true)}>
          Editar
        </Button>
      </header>

      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[22rem_minmax(0,1fr)] lg:items-start lg:gap-10">
        {/* Desktop left column: actions, numbers, notes */}
        <div className="flex flex-col gap-5 lg:sticky lg:top-8">
          <div className="grid grid-cols-2 gap-2">
            <Button icon={<CalendarPlus className="size-4" />} onClick={() => newAppointment({ client: c })}>
              Agendar
            </Button>
            <WhatsAppButton template={sinceLast && sinceLast > 45 ? 'missYou' : 'retouch'} phone={c.phone} clientName={c.name} clientId={c.id} label="WhatsApp" />
          </div>

          <div className="grid grid-cols-3 gap-2">
            <Card className="!p-3 text-center">
              <p className="text-xl font-semibold">{c.visits}</p>
              <p className="text-xs text-muted">visitas</p>
            </Card>
            <Card className="!p-3 text-center">
              <p className="text-xl font-semibold">{formatMoney(c.totalSpent)}</p>
              <p className="text-xs text-muted">ha pagado</p>
            </Card>
            <Card className="!p-3 text-center">
              <p className="text-xl font-semibold">{c.avgDaysBetween ? `${c.avgDaysBetween} d` : '—'}</p>
              <p className="text-xs text-muted">viene cada</p>
            </Card>
          </div>

          {(c.noShows > 0 || retouchDay || (loyalty?.enabled && c.visits > 0) || c.depositRule !== 'inherit') && (
            <Card className="flex flex-col gap-1.5 text-sm">
              {retouchDay && !upcoming.length && <p>✨ Retoque sugerido: {capitalize(formatLongDate(`${retouchDay}T17:00:00.000Z`))}</p>}
              {c.noShows > 0 && (
                <p className="text-danger">
                  No ha venido {c.noShows} {c.noShows === 1 ? 'vez' : 'veces'}.
                </p>
              )}
              {c.depositRule === 'always' && <p>Siempre paga abono.</p>}
              {c.depositRule === 'never' && <p>Clienta de confianza: no se le pide abono.</p>}
              {loyalty?.enabled && c.visits > 0 && (
                <p>
                  🎁 Fidelidad: {c.visits % loyalty.everyN}/{loyalty.everyN} visitas para su premio.
                </p>
              )}
            </Card>
          )}

          {c.notes && (
            <Card>
              <p className="text-sm font-semibold text-muted">Notas</p>
              <p className="whitespace-pre-line">{c.notes}</p>
            </Card>
          )}
        </div>

        {/* Desktop right column: appointments, designs, history */}
        <div className="flex flex-col gap-5">
          {upcoming.length > 0 && (
            <section>
              <SectionTitle>Próximas citas</SectionTitle>
              <div className="flex flex-col gap-2 lg:grid lg:grid-cols-2">
                {upcoming.map(a => (
                  <AppointmentCard key={a.id} a={a} onOpen={setOpenId} />
                ))}
              </div>
            </section>
          )}
          {c.photos.length > 0 && (
            <section>
              <SectionTitle>Sus diseños</SectionTitle>
              <ul className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:grid lg:grid-cols-6 lg:overflow-visible lg:px-0">
                {c.photos.map(p => (
                  <li key={p.id} className="w-28 shrink-0 snap-start lg:w-auto">
                    <button type="button" onClick={() => setOpenId(p.appointmentId)} className="block w-full" aria-label="Ver la cita de este diseño">
                      <Thumb src={photoUrl(p.key, 'thumb')} alt={`Diseño de ${c.name}`} />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section>
            <SectionTitle>Historial</SectionTitle>
            {past.length ? (
              <ul className="flex flex-col overflow-hidden rounded-card bg-surface ring-1 ring-nude/60">
                {past.map(a => (
                  <li key={a.id} className="border-b border-nude/50 last:border-0">
                    <button type="button" onClick={() => setOpenId(a.id)} className="flex w-full justify-between gap-3 px-4 py-3 text-left hover:bg-blush/40">
                      <span className="min-w-0">
                        <span className="block font-medium">
                          {capitalize(formatLongDate(a.startsAt))}, {formatTime(a.startsAt)}
                        </span>
                        <span className="block truncate text-sm text-muted">{a.services.map(s => s.name).join(' + ')}</span>
                      </span>
                      <span className="shrink-0 text-sm text-muted">
                        {a.status === 'completed' ? formatMoney(a.paid) : a.status === 'no_show' ? 'No vino' : a.status === 'cancelled' ? 'Cancelada' : ''}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-1 text-sm text-muted">Todavía no tiene citas pasadas.</p>
            )}
          </section>

          <ClientOptions client={c} />
        </div>
      </div>

      <AppointmentSheet id={openId} onClose={() => setOpenId(null)} />
      {editing && <EditClientSheet c={c} onClose={() => setEditing(false)} />}
    </div>
  )
}

const ruleOptions: { value: DepositRule; label: string; hint: string }[] = [
  { value: 'inherit', label: 'Según mis reglas', hint: 'Usa la configuración general de abonos' },
  { value: 'never', label: 'Nunca pedirle abono', hint: 'Clienta de confianza' },
  { value: 'always', label: 'Siempre pedirle abono', hint: 'Por ejemplo, si ha incumplido' },
]

function EditClientSheet({ c, onClose }: { c: Detail; onClose: () => void }) {
  const [name, setName] = useState(c.name)
  const [phone, setPhone] = useState(formatPhone(c.phone))
  const [bday, setBday] = useState<string | null>(c.birthday)
  const [notes, setNotes] = useState(c.notes ?? '')
  const [rule, setRule] = useState<DepositRule>(c.depositRule)
  const birthday = completeBirthday(bday)
  const shared = useSharedPhone()
  const save = useAction((sharePhone: boolean) => api(`admin/clients/${c.id}`, { method: 'PATCH', body: { name, phone, birthday, notes, depositRule: rule, sharePhone } }), {
    success: 'Clienta actualizada',
    onError: shared.handle,
    onSuccess: onClose,
  })
  return (
    <Sheet
      open
      onClose={onClose}
      title="Editar clienta"
      footer={
        <Button block size="lg" loading={save.isPending && !save.variables} onClick={() => save.mutate(false)}>
          Guardar
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Nombre" htmlFor="ec-name">
          <TextInput id="ec-name" value={name} onChange={e => setName(e.target.value)} />
        </Field>
        <Field label="WhatsApp" htmlFor="ec-phone">
          <TextInput
            id="ec-phone"
            type="tel"
            inputMode="tel"
            value={phone}
            onChange={e => {
              setPhone(e.target.value)
              shared.reset()
            }}
          />
        </Field>
        {shared.conflict && <SharedPhoneNotice message={shared.conflict} loading={save.isPending && !!save.variables} onConfirm={() => save.mutate(true)} />}
        <Field label="Cumpleaños" htmlFor="ec-bday">
          <BirthdayField id="ec-bday" value={bday} onChange={setBday} />
        </Field>
        <Field label="Abono" htmlFor="ec-rule">
          <Picker id="ec-rule" label="Regla de abono" value={rule} onChange={setRule} options={ruleOptions} />
        </Field>
        <Field label="Notas" htmlFor="ec-notes" hint="Ej.: le gusta almendrada, piel sensible, colores favoritos.">
          <TextArea id="ec-notes" value={notes} onChange={e => setNotes(e.target.value)} />
        </Field>
      </div>
    </Sheet>
  )
}

import { Link } from '@tanstack/react-router'
import { AlertCircle, Cake, CalendarClock, Check, Package, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { capitalize, dayToIso, formatLongDate, formatMoney, formatShortDate, firstName } from '@shared/format'
import { formatPhone } from '@shared/phone'
import { api } from '@/lib/api'
import { useAction, useBootstrap, useToday } from '@/lib/queries'
import { WhatsAppButton } from '@/lib/whatsapp'
import { Button, Card, EmptyState, ErrorBox, SectionTitle, Skeleton, SkeletonList } from '@/components/ui'
import { AppointmentCard } from './AppointmentCard'
import { AppointmentSheet } from './AppointmentSheet'
import { useNewAppointment } from './AppShell'
import { EnablePushCard } from './NotificationsPage'
import { WaitlistItem } from './WaitlistPage'
import { setBadge } from '@/lib/push'
import { useEffect } from 'react'

function greeting() {
  const h = Number(new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', hour: 'numeric', hour12: false }).format(new Date()))
  return h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches'
}

export function Today() {
  const { data, isPending, isError, refetch } = useToday()
  const boot = useBootstrap()
  const newAppointment = useNewAppointment()
  const [openId, setOpenId] = useState<string | null>(null)
  // Keep the number on the app icon in sync with pending reservations.
  useEffect(() => {
    if (data) setBadge(data.pending.length)
  }, [data])
  const confirm = useAction((id: string) => api(`admin/appointments/${id}/status`, { body: { status: 'confirmed' } }), { success: 'Cita confirmada' })

  return (
    <div className="flex flex-col gap-6">
      <header>
        <p className="text-sm text-muted">{data ? capitalize(formatLongDate(dayToIso(data.day))) : ' '}</p>
        <h1 className="font-display text-4xl font-semibold">
          {greeting()}
          {boot.data ? `, ${firstName(boot.data.owner.name)}` : ''}
        </h1>
      </header>

      <EnablePushCard />

      {isPending ? (
        <>
          <div className="grid grid-cols-2 gap-3 lg:max-w-[60%]">
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
          </div>
          <SkeletonList rows={3} />
        </>
      ) : isError ? (
        <ErrorBox message="No se pudo cargar tu día." onRetry={() => refetch()} />
      ) : (
        <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] lg:items-start lg:gap-10">
          <div className="flex flex-col gap-6">
            <div className="grid grid-cols-2 gap-3">
              <Card>
                <p className="text-sm text-muted">Ingresos de hoy</p>
                <p className="mt-1 text-2xl font-semibold tabular-nums">{formatMoney(data.incomeToday)}</p>
              </Card>
              <Card>
                <p className="text-sm text-muted">Citas de hoy</p>
                <p className="mt-1 text-2xl font-semibold tabular-nums">{data.today.filter(a => a.status !== 'no_show').length}</p>
              </Card>
            </div>

            {data.pending.length > 0 && (
              <section>
                <SectionTitle>Por confirmar ({data.pending.length})</SectionTitle>
                <div className="flex flex-col gap-5">
                  {data.pending.map(a => (
                    <div key={a.id} className="flex flex-col gap-2">
                      <AppointmentCard a={a} onOpen={setOpenId} />
                      <div className="flex gap-2 px-1">
                        <Button
                          className="flex-1"
                          icon={<Check className="size-4" />}
                          loading={confirm.isPending && confirm.variables === a.id}
                          disabled={confirm.isPending}
                          onClick={() => confirm.mutate(a.id)}
                        >
                          Confirmar
                        </Button>
                        <WhatsAppButton
                          template={a.depositRequired && a.depositStatus === 'pending' ? 'depositRequest' : 'confirm'}
                          phone={a.clientPhone}
                          clientName={a.clientName}
                          appointment={a}
                          label={a.depositRequired && a.depositStatus === 'pending' ? 'Pedir abono' : 'Escribirle'}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <section>
              <SectionTitle>Hoy</SectionTitle>
              {data.today.length ? (
                <div className="flex flex-col gap-2">
                  {data.today.map(a => (
                    <AppointmentCard key={a.id} a={a} onOpen={setOpenId} />
                  ))}
                </div>
              ) : (
                <EmptyState
                  title="Día libre por ahora"
                  action={
                    <Button variant="soft" onClick={() => newAppointment()}>
                      Agendar una cita
                    </Button>
                  }
                >
                  Cuando tengas citas hoy, aparecen aquí en orden.
                </EmptyState>
              )}
            </section>
          </div>

          {/* Desktop: reminders and notices in a side column */}
          <div className="flex flex-col gap-6 lg:sticky lg:top-8">
            {data.tomorrow.length > 0 && (
              <section>
                <SectionTitle>Recordatorios para mañana</SectionTitle>
                <Card className="flex flex-col divide-y divide-nude/60 !p-0">
                  {data.tomorrow.map(a => {
                    const sent = a.messages.includes('reminderDayBefore')
                    return (
                      <div key={a.id} className="flex items-center justify-between gap-3 px-4 py-3">
                        <button type="button" className="min-w-0 text-left" onClick={() => setOpenId(a.id)}>
                          <p className="truncate font-semibold">{a.clientName}</p>
                          <p className="truncate text-sm text-muted">{a.services.map(s => s.name).join(' + ')}</p>
                        </button>
                        <WhatsAppButton
                          template="reminderDayBefore"
                          phone={a.clientPhone}
                          clientName={a.clientName}
                          appointment={a}
                          label={sent ? 'Enviado' : 'Recordar'}
                          size="sm"
                          variant={sent ? 'secondary' : 'whatsapp'}
                        />
                      </div>
                    )
                  })}
                </Card>
              </section>
            )}

            {(data.birthdays.length > 0 || data.retouch.length > 0) && (
              <section>
                <SectionTitle>Para escribirles</SectionTitle>
                <Card className="flex flex-col divide-y divide-nude/60 !p-0">
                  {data.birthdays.map(c => (
                    <div key={`b-${c.id}`} className="flex items-center justify-between gap-3 px-4 py-3">
                      <Link to="/app/clientas/$id" params={{ id: c.id }} className="min-w-0">
                        <p className="flex items-center gap-1.5 truncate font-semibold">
                          <Cake className="size-4 text-wine" /> {c.name}
                        </p>
                        <p className="text-sm text-muted">Cumpleaños {formatShortDate(dayToIso(`${data.day.slice(0, 4)}-${c.birthday}`))}</p>
                      </Link>
                      <WhatsAppButton template="birthday" phone={c.phone} clientName={c.name} clientId={c.id} label="Felicitar" size="sm" />
                    </div>
                  ))}
                  {data.retouch.map(c => (
                    <div key={`r-${c.id}`} className="flex items-center justify-between gap-3 px-4 py-3">
                      <Link to="/app/clientas/$id" params={{ id: c.id }} className="min-w-0">
                        <p className="flex items-center gap-1.5 truncate font-semibold">
                          <Sparkles className="size-4 text-wine" /> {c.name}
                        </p>
                        <p className="truncate text-sm text-muted">
                          Retoque {c.dueDay < data.day ? 'atrasado' : ''} · {c.service} · {formatPhone(c.phone)}
                        </p>
                      </Link>
                      <WhatsAppButton template="retouch" phone={c.phone} clientName={c.name} clientId={c.id} label="Escribir" size="sm" />
                    </div>
                  ))}
                </Card>
              </section>
            )}

            {data.waitlistWithSpace.length > 0 && (
              <section>
                <SectionTitle
                  action={
                    <Link to="/app/mas/espera" className="text-sm font-semibold text-wine">
                      Ver lista
                    </Link>
                  }
                >
                  Se liberó espacio
                </SectionTitle>
                <ul className="flex flex-col gap-2">
                  {data.waitlistWithSpace.map(w => (
                    <li key={w.id}>
                      <WaitlistItem entry={w} compact />
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {data.waitlistWithSpace.length === 0 && data.waitlistCount > 0 && (
              <Link to="/app/mas/espera" className="flex items-center gap-3 rounded-card bg-surface px-4 py-3 text-sm ring-1 ring-nude/60">
                <CalendarClock className="size-5 shrink-0 text-wine" />
                <span className="flex-1">
                  <strong>{data.waitlistCount === 1 ? '1 persona' : `${data.waitlistCount} personas`}</strong> en lista de espera.
                </span>
                <span className="font-semibold text-wine">Ver</span>
              </Link>
            )}

            {data.lowSupplies.length > 0 && (
              <Link to="/app/mas/insumos" className="flex items-start gap-3 rounded-card bg-blush px-4 py-3 text-sm">
                <Package className="mt-0.5 size-5 shrink-0 text-wine" />
                <span>
                  <strong>Se está acabando:</strong> {data.lowSupplies.map(s => `${s.name} (${s.stock.toLocaleString('es-CO')})`).join(', ')}.{' '}
                  <span className="font-semibold text-wine underline">Ver insumos</span>
                </span>
              </Link>
            )}

            {(data.missingPrices > 0 || data.unconfirmedDurations > 0) && (
              <Link to="/app/mas/servicios" className="flex items-start gap-3 rounded-card bg-blush px-4 py-3 text-sm">
                <AlertCircle className="mt-0.5 size-5 shrink-0 text-wine" />
                <span>
                  {data.missingPrices > 0 && (
                    <>
                      <strong>{data.missingPrices} servicios sin precio.</strong>{' '}
                    </>
                  )}
                  {data.unconfirmedDurations > 0 && <>Confirma cuánto te demoras en {data.unconfirmedDurations} servicios para que las horas libres salgan exactas. </>}
                  <span className="font-semibold text-wine underline">Revisar servicios</span>
                </span>
              </Link>
            )}
          </div>
        </div>
      )}
      <AppointmentSheet id={openId} onClose={() => setOpenId(null)} />
    </div>
  )
}

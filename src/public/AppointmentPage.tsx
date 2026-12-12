import { DesktopFrame } from './DesktopFrame'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useParams } from '@tanstack/react-router'
import { CalendarPlus, MessageCircle } from 'lucide-react'
import { useEffect, useState } from 'react'
import { capitalize, formatDuration, formatLongDate, formatMoney, formatTime } from '@shared/format'
import { whatsappUrl } from '@shared/messages'
import type { PublicAppointment } from '@shared/types'
import { api, errorMessage } from '@/lib/api'
import { Button, cx, ErrorBox, Skeleton } from '@/components/ui'
import { downloadIcs } from './ics'
import { track } from './track'
import { PaymentAccounts } from './PaymentAccounts'

const statusText: Record<PublicAppointment['status'], { label: string; tone: string }> = {
  pending: { label: 'Por confirmar', tone: 'bg-sand/35' },
  confirmed: { label: 'Confirmada', tone: 'bg-blush text-wine' },
  arrived: { label: 'En atención', tone: 'bg-blush text-wine' },
  completed: { label: 'Terminada', tone: 'bg-sage/20' },
  no_show: { label: 'No asististe', tone: 'bg-danger/10 text-danger' },
  cancelled: { label: 'Cancelada', tone: 'bg-ink/8 text-muted' },
}

export function AppointmentPage() {
  const { token } = useParams({ from: '/cita/$token' })
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['public-appointment', token], queryFn: () => api<PublicAppointment>(`public/appointments/${token}`) })
  const [confirming, setConfirming] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    track('page_view')
    // Private page: keep it out of search engines.
    const m = document.createElement('meta')
    m.name = 'robots'
    m.content = 'noindex'
    document.head.appendChild(m)
    return () => m.remove()
  }, [])

  async function cancel() {
    setCancelling(true)
    setError(null)
    try {
      const a = await api<PublicAppointment>(`public/appointments/${token}/cancel`, { body: {} })
      qc.setQueryData(['public-appointment', token], a)
      setConfirming(false)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setCancelling(false)
    }
  }

  const a = q.data
  const duration = a ? a.services.reduce((s, x) => s + x.durationMin, 0) : 0
  const link = typeof location !== 'undefined' ? location.href : ''

  return (
    <DesktopFrame>
      <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-6 pt-[max(2.5rem,env(safe-area-inset-top))] pb-12 lg:min-h-0 lg:w-full lg:px-0 lg:py-0">
        <Link to="/" className="font-display text-2xl font-semibold">
          Tatiana Arias <span className="text-wine italic">Estudio</span>
        </Link>
        {q.isPending ? (
          <div className="flex flex-col gap-3">
            <Skeleton className="h-10 w-48" />
            <Skeleton className="h-40" />
          </div>
        ) : q.isError || !a ? (
          <ErrorBox message="No encontramos esta cita. Revisa el link o escríbele a Tatiana." />
        ) : (
          <>
            <div>
              <span className={cx('inline-flex h-7 items-center rounded-full px-3 text-sm font-semibold', statusText[a.status].tone)}>{statusText[a.status].label}</span>
              <h1 className="mt-3 font-display text-4xl leading-tight font-semibold">Hola, {a.clientName}</h1>
            </div>
            <section className="flex flex-col gap-2 rounded-card bg-surface p-5 ring-1 ring-nude/60">
              <p className="text-lg font-semibold">
                {capitalize(formatLongDate(a.startsAt))}, {formatTime(a.startsAt)}
              </p>
              <p className="text-muted">
                {a.services.map(s => s.name).join(' + ')} · {formatDuration(duration)}
              </p>
              <p className="font-semibold">{a.complimentary ? 'Obsequio 🎁' : formatMoney(a.expectedTotal)}</p>
              {a.depositRequired && (
                <div className="mt-2 rounded-2xl bg-blush px-4 py-3 text-sm">
                  <p className="font-semibold">
                    Abono de {formatMoney(a.depositAmount)}: {a.depositStatus === 'received' ? 'recibido ✓' : 'pendiente'}
                  </p>
                  {a.depositStatus === 'pending' && (
                    <div className="mt-3 flex flex-col gap-2">
                      <PaymentAccounts accounts={a.payments} />
                      {a.paymentInstructions && <p className="whitespace-pre-line">{a.paymentInstructions}</p>}
                    </div>
                  )}
                </div>
              )}
              <p className="mt-2 text-sm text-muted">{a.business.address ? `${a.business.address}, ${a.business.city}` : a.business.city}</p>
            </section>

            {['pending', 'confirmed'].includes(a.status) && (
              <div className="flex flex-col gap-2">
                <a
                  href={whatsappUrl(a.business.whatsapp, `Hola Tatiana 💅🏻 sobre mi cita del ${formatLongDate(a.startsAt)} a las ${formatTime(a.startsAt)}: ${link}`)}
                  target="_blank"
                  rel="noopener"
                  className="inline-flex h-13 items-center justify-center gap-2 rounded-full bg-whatsapp px-5 font-semibold text-white"
                >
                  <MessageCircle className="size-5" /> Escribirle a Tatiana
                </a>
                <Button
                  variant="secondary"
                  size="lg"
                  icon={<CalendarPlus className="size-5" />}
                  onClick={() =>
                    downloadIcs({
                      title: 'Cita con Tatiana Arias 💅🏻',
                      startsAt: a.startsAt,
                      endsAt: new Date(new Date(a.startsAt).getTime() + duration * 60_000).toISOString(),
                      description: `${a.services.map(s => s.name).join(' + ')}\n${link}`,
                      location: a.business.address ? `${a.business.address}, ${a.business.city}` : a.business.city,
                      url: link,
                    })
                  }
                >
                  Agregar a mi calendario
                </Button>
                {a.canCancel ? (
                  confirming ? (
                    <div className="mt-2 flex flex-col gap-2 rounded-2xl bg-danger/8 p-4">
                      <p className="text-sm">¿Seguro que quieres cancelar? El espacio quedará libre para otra persona.</p>
                      <div className="flex gap-2">
                        <Button variant="ghost" onClick={() => setConfirming(false)}>
                          No
                        </Button>
                        <Button className="flex-1 !bg-danger !text-white" loading={cancelling} onClick={cancel}>
                          Sí, cancelar
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <button type="button" onClick={() => setConfirming(true)} className="mt-2 py-2 text-sm font-semibold text-danger underline">
                      Cancelar mi cita
                    </button>
                  )
                ) : (
                  <p className="mt-2 text-center text-sm text-muted">Para cancelar o cambiar tu cita, escríbele a Tatiana por WhatsApp.</p>
                )}
                {error && (
                  <p role="alert" className="text-sm text-danger">
                    {error}
                  </p>
                )}
              </div>
            )}
            {a.status === 'cancelled' && (
              <Link to="/" className="inline-flex h-13 items-center justify-center rounded-full bg-wine px-5 font-semibold text-white">
                Reservar otra cita
              </Link>
            )}
          </>
        )}
      </main>
    </DesktopFrame>
  )
}

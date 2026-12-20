import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { CalendarClock, Check, ChevronRight, Clock, Gift, Pencil, Phone, UserCheck, UserX, Wallet, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { formatDuration, formatLongDate, formatMoney, formatTime, capitalize } from '@shared/format'
import { formatPhone } from '@shared/phone'
import type { AppointmentStatus, AppointmentSummary, PaymentMethod } from '@shared/types'
import { api } from '@/lib/api'
import { keys, useAction, useBootstrap, useClient } from '@/lib/queries'
import { WhatsAppButton } from '@/lib/whatsapp'
import { Button, Card, ErrorBox, Field, MoneyInput, Picker, Sheet, Skeleton, SkeletonList, TextArea, TextInput, Toggle } from '@/components/ui'
import { CustomServices, customPayload, DayTimePicker, ServiceChips, servicesSummary, type CustomDraft } from './pickers'
import { photoUrl } from '@shared/media'
import type { AppointmentPhoto } from '@shared/types'
import { PhotoUploadButton, Thumb } from '@/components/photos'
import { galleryKey } from './GalleryPage'
import { ShareQrButton } from './PaymentsPage'
import { Images, Trash2 } from 'lucide-react'
import { depositLabel, methodOptions, StatusBadge } from './status'

type View = 'detail' | 'reschedule' | 'services' | 'checkout' | 'cancel' | 'deposit'

export function AppointmentSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const [view, setView] = useState<View>('detail')
  useEffect(() => setView('detail'), [id])
  const q = useQuery({ queryKey: keys.appointment(id ?? ''), queryFn: () => api<AppointmentSummary>(`admin/appointments/${id}`), enabled: !!id })
  const a = q.data
  const titles: Record<View, string> = {
    detail: a ? a.clientName : 'Cita',
    reschedule: 'Reprogramar',
    services: 'Cambiar servicios',
    checkout: a?.complimentary ? 'Terminar cita' : 'Terminar y cobrar',
    cancel: 'Cancelar cita',
    deposit: 'Abono recibido',
  }
  return (
    <Sheet open={!!id} onClose={onClose} title={titles[view]} wide>
      {q.isPending ? (
        <SkeletonList rows={3} />
      ) : q.isError || !a ? (
        <ErrorBox message="No se pudo cargar la cita." onRetry={() => q.refetch()} />
      ) : view === 'reschedule' ? (
        <Reschedule a={a} done={() => setView('detail')} />
      ) : view === 'services' ? (
        <EditServices a={a} done={() => setView('detail')} />
      ) : view === 'checkout' ? (
        <Checkout a={a} done={() => setView('detail')} />
      ) : view === 'cancel' ? (
        <Cancel a={a} done={() => setView('detail')} />
      ) : view === 'deposit' ? (
        <DepositReceived a={a} done={() => setView('detail')} />
      ) : (
        <Detail a={a} setView={setView} onClose={onClose} />
      )}
    </Sheet>
  )
}

function Detail({ a, setView, onClose }: { a: AppointmentSummary; setView: (v: View) => void; onClose: () => void }) {
  const { data } = useBootstrap()
  const [note, setNote] = useState(a.internalNote ?? '')
  const setStatus = useAction((status: AppointmentStatus) => api(`admin/appointments/${a.id}/status`, { body: { status } }), { success: 'Listo' })
  const saveNote = useAction((internalNote: string) => api(`admin/appointments/${a.id}`, { method: 'PATCH', body: { internalNote } }), { success: 'Nota guardada' })
  const setGift = useAction((complimentary: boolean) => api(`admin/appointments/${a.id}`, { method: 'PATCH', body: { complimentary } }), {
    success: v => (v ? 'Marcada como obsequio 🎁' : 'Ya no es obsequio'),
  })
  const duration = a.services.reduce((s, x) => s + x.durationMin, 0)
  const sent = (t: string) => a.messages.includes(t)
  const busy = setStatus.isPending ? setStatus.variables : null
  const upcoming = ['pending', 'confirmed'].includes(a.status)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={a.status} />
        {a.source === 'online' && <span className="rounded-full bg-surface px-2.5 py-0.5 text-xs font-semibold ring-1 ring-nude">Reservó en línea</span>}
        {a.complimentary && <span className="rounded-full bg-sand/40 px-2.5 py-0.5 text-xs font-semibold">🎁 Obsequio</span>}
      </div>

      <Card className="flex flex-col gap-3">
        <p className="flex items-center gap-2 text-lg font-semibold">
          <CalendarClock className="size-5 text-wine" />{' '}
          <span>
            {capitalize(formatLongDate(a.startsAt))}, <span className="whitespace-nowrap">{formatTime(a.startsAt)}</span>
          </span>
        </p>
        <p className="flex items-center gap-2 text-sm text-muted">
          <Clock className="size-4" /> {formatDuration(duration)} · termina {formatTime(new Date(new Date(a.startsAt).getTime() + duration * 60_000).toISOString())}
        </p>
        <ul className="flex flex-col divide-y divide-nude/60">
          {a.services.map((s, i) => (
            <li key={i} className="flex justify-between gap-3 py-2 text-[15px]">
              <span>
                {s.kind === 'addon' && <span className="text-muted">+ </span>}
                {s.name}
              </span>
              <span className="tabular-nums">{s.price == null ? 'Sin precio' : formatMoney(s.price)}</span>
            </li>
          ))}
        </ul>
        <p className="flex justify-between border-t border-nude pt-2 font-semibold">
          <span>Total</span>
          {a.complimentary ? (
            <span>
              <span className="mr-2 text-sm font-normal text-muted line-through">{formatMoney(a.expectedTotal)}</span>Obsequio 🎁
            </span>
          ) : (
            <span>{formatMoney(a.expectedTotal)}</span>
          )}
        </p>
        {a.depositRequired && (
          <p className="flex justify-between text-sm">
            <span>{depositLabel[a.depositStatus]}</span>
            <span>{formatMoney(a.depositAmount)}</span>
          </p>
        )}
        {a.paid > 0 && (
          <p className="flex justify-between text-sm text-sage">
            <span>Pagado</span> <span>{formatMoney(a.paid)}</span>
          </p>
        )}
        {a.status !== 'cancelled' && a.status !== 'no_show' && (
          <Button variant="secondary" size="sm" icon={<Pencil className="size-4" />} disabled={!!busy} onClick={() => setView('services')}>
            Agregar o cambiar servicios
          </Button>
        )}
      </Card>

      <Card className="flex items-center justify-between gap-3">
        <Link to="/app/clientas/$id" params={{ id: a.clientId }} onClick={onClose} className="min-w-0 flex-1">
          <p className="font-semibold">{a.clientName}</p>
          <p className="flex items-center gap-1 text-sm text-muted">
            <Phone className="size-3.5" /> {formatPhone(a.clientPhone)}
          </p>
        </Link>
        <ChevronRight className="size-5 text-muted" />
      </Card>

      {a.clientNote && (
        <div className="rounded-2xl bg-sand/20 px-4 py-3 text-sm">
          <p className="font-semibold">Nota de la clienta</p>
          <p className="whitespace-pre-line">{a.clientNote}</p>
        </div>
      )}

      {/* Main actions by state */}
      <div className="grid grid-cols-2 gap-2">
        {a.status === 'pending' && (
          <Button className="col-span-2" size="lg" icon={<Check className="size-5" />} loading={busy === 'confirmed'} disabled={!!busy} onClick={() => setStatus.mutate('confirmed')}>
            Confirmar cita
          </Button>
        )}
        {a.status === 'confirmed' && (
          <>
            <Button icon={<UserCheck className="size-4" />} loading={busy === 'arrived'} disabled={!!busy} onClick={() => setStatus.mutate('arrived')}>
              Llegó
            </Button>
            <Button variant="secondary" icon={<UserX className="size-4" />} loading={busy === 'no_show'} disabled={!!busy} onClick={() => setStatus.mutate('no_show')}>
              No vino
            </Button>
          </>
        )}
        {(a.status === 'arrived' || a.status === 'confirmed') && (
          <Button
            className="col-span-2"
            size="lg"
            variant={a.status === 'arrived' ? 'primary' : 'soft'}
            icon={a.complimentary ? <Gift className="size-5" /> : <Wallet className="size-5" />}
            disabled={!!busy}
            onClick={() => setView('checkout')}
          >
            {a.complimentary ? 'Terminar cita (obsequio)' : 'Terminar y cobrar'}
          </Button>
        )}
        {(a.status === 'cancelled' || a.status === 'no_show') && (
          <Button className="col-span-2" variant="secondary" loading={busy === 'confirmed'} onClick={() => setStatus.mutate('confirmed')}>
            Reactivar cita
          </Button>
        )}
        {upcoming && (
          <>
            <Button variant="secondary" disabled={!!busy} onClick={() => setView('reschedule')}>
              Reprogramar
            </Button>
            <Button variant="danger" icon={<X className="size-4" />} disabled={!!busy} onClick={() => setView('cancel')}>
              Cancelar
            </Button>
          </>
        )}
        {a.depositRequired && a.depositStatus === 'pending' && upcoming && (
          <Button className="col-span-2" variant="soft" onClick={() => setView('deposit')}>
            Marcar abono recibido
          </Button>
        )}
      </div>

      {/* WhatsApp */}
      <div className="flex flex-col gap-2">
        <p className="px-1 text-sm font-semibold text-muted">WhatsApp</p>
        {a.depositRequired && a.depositStatus === 'pending' && upcoming && (
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <WhatsAppButton template="depositRequest" phone={a.clientPhone} clientName={a.clientName} appointment={a} label="Pedir abono" block sent={sent('depositRequest')} />
            <ShareQrButton text={`Abono para tu cita con Tatiana Arias 💅🏻`} />
          </div>
        )}
        {a.status === 'arrived' && !a.complimentary && (
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <WhatsAppButton template="paymentRequest" phone={a.clientPhone} clientName={a.clientName} appointment={a} label="Enviar datos de pago" block sent={sent('paymentRequest')} />
            <ShareQrButton text="Datos para pagar — Tatiana Arias 💅🏻" />
          </div>
        )}
        {upcoming && <WhatsAppButton template="confirm" phone={a.clientPhone} clientName={a.clientName} appointment={a} label="Enviar confirmación" block sent={sent('confirm')} />}
        {a.depositStatus === 'received' && upcoming && (
          <WhatsAppButton
            template="depositReceived"
            phone={a.clientPhone}
            clientName={a.clientName}
            appointment={a}
            label="Avisar abono recibido"
            variant="secondary"
            block
            sent={sent('depositReceived')}
          />
        )}
        {upcoming && (
          <div className="grid gap-2 sm:grid-cols-2">
            <WhatsAppButton
              template="reminderDayBefore"
              phone={a.clientPhone}
              clientName={a.clientName}
              appointment={a}
              label="Recordar el día antes"
              variant="secondary"
              block
              sent={sent('reminderDayBefore')}
            />
            <WhatsAppButton
              template="reminderSameDay"
              phone={a.clientPhone}
              clientName={a.clientName}
              appointment={a}
              label="Recordar el mismo día"
              variant="secondary"
              block
              sent={sent('reminderSameDay')}
            />
          </div>
        )}
        {a.status === 'cancelled' && <WhatsAppButton template="cancelled" phone={a.clientPhone} clientName={a.clientName} appointment={a} label="Avisar cancelación" block sent={sent('cancelled')} />}
        {a.status === 'completed' && data?.settings.business.googleReviewUrl && (
          <WhatsAppButton template="review" phone={a.clientPhone} clientName={a.clientName} appointment={a} label="Pedir reseña" variant="secondary" block sent={sent('review')} />
        )}
      </div>

      {!['pending', 'cancelled'].includes(a.status) && <ResultPhotos a={a} />}

      {a.status !== 'completed' && (
        <Card className="!py-2">
          <Toggle
            checked={a.complimentary}
            onChange={v => setGift.mutate(v)}
            loading={setGift.isPending}
            disabled={setGift.isPending}
            label="Es de obsequio 🎁"
            description="No se cobra y no cuenta en tus ganancias."
          />
        </Card>
      )}

      <ReferencePhotos a={a} />

      <Field label="Nota (solo la ves tú)" htmlFor="internal-note">
        <TextArea id="internal-note" value={note} onChange={e => setNote(e.target.value)} />
      </Field>
      {note !== (a.internalNote ?? '') && (
        <Button variant="secondary" loading={saveNote.isPending} onClick={() => saveNote.mutate(note)}>
          Guardar nota
        </Button>
      )}
    </div>
  )
}

/**
 * What was actually done can change on the spot (she asked for one more service). Editable before,
 * during and after the appointment; on an already charged one, the extra money is charged here too.
 */
function EditServices({ a, done }: { a: AppointmentSummary; done: () => void }) {
  const { data } = useBootstrap()
  const [serviceIds, setServiceIds] = useState<string[]>(() => a.services.map(s => s.serviceId).filter((x): x is string => !!x))
  const [custom, setCustom] = useState<CustomDraft[]>(() =>
    a.services.filter(s => !s.serviceId).map((s, i) => ({ key: `old-${i}`, name: s.name, price: s.price ?? 0, durationMin: s.durationMin })),
  )
  const summary = servicesSummary(data?.services ?? [], serviceIds, custom)
  const charged = a.status === 'completed' && !a.complimentary
  // A service without price makes the total unknown: she types what she charged.
  const difference = summary.total == null ? null : summary.total - a.paid
  const showCharge = charged && (difference == null || difference > 0)
  const [chargeExtra, setChargeExtra] = useState(true)
  const [extra, setExtra] = useState<number | null>(null)
  const [method, setMethod] = useState<PaymentMethod>('cash')
  const extraAmount = extra ?? (difference != null && difference > 0 ? difference : null)
  const charging = showCharge && chargeExtra && (extraAmount ?? 0) > 0

  const save = useAction(
    () =>
      api<AppointmentSummary>(`admin/appointments/${a.id}/services`, {
        body: { serviceIds, customServices: customPayload(custom), extraPayment: charging ? { amount: extraAmount, method } : null },
      }),
    { success: charging ? 'Servicios actualizados y cobro guardado' : 'Servicios actualizados', onSuccess: done },
  )

  return (
    <div className="flex flex-col gap-5">
      <section>
        <h3 className="mb-1 font-semibold">Servicios de la cita</h3>
        <p className="mb-3 text-sm text-muted">Marca lo que le hiciste. Si se antojó de algo más, agrégalo aquí.</p>
        <ServiceChips selected={serviceIds} onChange={setServiceIds} />
      </section>
      <CustomServices value={custom} onChange={setCustom} />

      <Card className="flex flex-col gap-1 text-[15px]">
        <p className="flex justify-between">
          <span className="text-muted">Antes</span> <span className="tabular-nums">{formatMoney(a.expectedTotal)}</span>
        </p>
        <p className="flex justify-between font-semibold">
          <span>Nuevo total</span> <span className="tabular-nums">{a.complimentary ? 'Obsequio 🎁' : formatMoney(summary.total)}</span>
        </p>
        <p className="text-sm text-muted">Duración: {formatDuration(summary.duration)}</p>
        {charged && (
          <p className="flex justify-between text-sm text-sage">
            <span>Ya te pagó</span> <span className="tabular-nums">{formatMoney(a.paid)}</span>
          </p>
        )}
      </Card>

      {showCharge && (
        <div className="flex flex-col gap-3">
          <Toggle
            checked={chargeExtra}
            onChange={setChargeExtra}
            label={difference != null ? `Cobrar la diferencia (${formatMoney(difference)})` : 'Cobrar lo de más'}
            description={difference != null ? 'Apágalo si no te pagó lo de más.' : 'Un servicio no tiene precio: escribe cuánto te pagó de más.'}
          />
          {chargeExtra && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Te pagó" htmlFor="es-extra">
                <MoneyInput id="es-extra" value={extraAmount} onChange={setExtra} />
              </Field>
              <Field label="Método" htmlFor="es-method">
                <Picker id="es-method" label="Método de pago" value={method} onChange={setMethod} options={methodOptions} />
              </Field>
            </div>
          )}
        </div>
      )}
      {!charged && a.status !== 'completed' && <p className="text-sm text-muted">El nuevo total es el que te aparece al momento de cobrar.</p>}

      <div className="flex gap-2">
        <Button variant="ghost" onClick={done}>
          Volver
        </Button>
        <Button className="flex-1" size="lg" disabled={!summary.hasMain} loading={save.isPending} onClick={() => save.mutate(undefined)}>
          {charging ? `Guardar y cobrar ${formatMoney(extraAmount!)}` : 'Guardar servicios'}
        </Button>
      </div>
    </div>
  )
}

function Reschedule({ a, done }: { a: AppointmentSummary; done: () => void }) {
  const { data } = useBootstrap()
  const original = a.services.map(s => s.serviceId).filter((x): x is string => !!x)
  const [serviceIds, setServiceIds] = useState<string[]>(original)
  const [startsAt, setStartsAt] = useState<string | null>(null)
  const [force, setForce] = useState(false)
  // One-off services typed in when booking stay as they are; only catalog services are edited here.
  const customLines = a.services.filter(s => !s.serviceId)
  const customMin = customLines.reduce((n, s) => n + s.durationMin, 0)
  const summary = servicesSummary(data?.services ?? [], serviceIds)
  const changedServices = serviceIds.join() !== original.join()
  const save = useAction(
    () => api<AppointmentSummary>(`admin/appointments/${a.id}`, { method: 'PATCH', body: { startsAt: startsAt ?? a.startsAt, serviceIds: changedServices ? serviceIds : undefined, force } }),
    {
      success: 'Cita reprogramada. Avísale por WhatsApp.',
      onSuccess: done,
    },
  )
  return (
    <div className="flex flex-col gap-5">
      <section>
        <h3 className="mb-2 font-semibold">Servicios</h3>
        <ServiceChips selected={serviceIds} onChange={setServiceIds} />
        {customLines.length > 0 && (
          <p className="mt-3 rounded-2xl bg-blush/50 px-4 py-3 text-sm">
            También: <strong>{customLines.map(s => s.name).join(', ')}</strong> (servicio personalizado, se mantiene)
          </p>
        )}
      </section>
      <section>
        <h3 className="mb-2 font-semibold">Nuevo día y hora</h3>
        <DayTimePicker serviceIds={summary.hasMain ? serviceIds : []} extraMin={customMin} value={startsAt} onChange={setStartsAt} excludeId={a.id} force={force} onForce={setForce} />
      </section>
      <div className="flex gap-2">
        <Button variant="ghost" onClick={done}>
          Volver
        </Button>
        <Button className="flex-1" disabled={(!summary.hasMain && !customLines.length) || (!startsAt && !changedServices)} loading={save.isPending} onClick={() => save.mutate(undefined)}>
          Guardar cambios
        </Button>
      </div>
      <WhatsAppButton template="rescheduled" phone={a.clientPhone} clientName={a.clientName} appointment={a} label="Avisar nueva hora (después de guardar)" variant="secondary" block />
    </div>
  )
}

function Cancel({ a, done }: { a: AppointmentSummary; done: () => void }) {
  const [reason, setReason] = useState('')
  const cancel = useAction(() => api(`admin/appointments/${a.id}/status`, { body: { status: 'cancelled', reason } }), { success: 'Cita cancelada', onSuccess: done })
  return (
    <div className="flex flex-col gap-4">
      <p>
        ¿Cancelar la cita de <strong>{a.clientName}</strong> del {formatLongDate(a.startsAt)} a las {formatTime(a.startsAt)}? El espacio queda libre para otras clientas.
      </p>
      <Field label="Motivo (opcional)" htmlFor="cancel-reason">
        <TextInput id="cancel-reason" value={reason} onChange={e => setReason(e.target.value)} placeholder="Ej.: la clienta no puede" />
      </Field>
      <div className="flex gap-2">
        <Button variant="ghost" onClick={done}>
          Volver
        </Button>
        <Button className="flex-1 !bg-danger !text-white" loading={cancel.isPending} onClick={() => cancel.mutate(undefined)}>
          Sí, cancelar
        </Button>
      </div>
    </div>
  )
}

function DepositReceived({ a, done }: { a: AppointmentSummary; done: () => void }) {
  const [amount, setAmount] = useState<number | null>(a.depositAmount)
  const [method, setMethod] = useState<PaymentMethod>('nequi')
  const save = useAction(() => api(`admin/appointments/${a.id}/deposit`, { body: { status: 'received', amount, method } }), { success: 'Abono registrado y cita confirmada', onSuccess: done })
  return (
    <div className="flex flex-col gap-4">
      <Field label="Valor recibido" htmlFor="dep-received">
        <MoneyInput id="dep-received" value={amount} onChange={setAmount} />
      </Field>
      <Field label="¿Cómo te pagó?" htmlFor="dep-method">
        <Picker id="dep-method" label="Método de pago" value={method} onChange={setMethod} options={methodOptions} />
      </Field>
      <div className="flex gap-2">
        <Button variant="ghost" onClick={done}>
          Volver
        </Button>
        <Button className="flex-1" disabled={!amount} loading={save.isPending} onClick={() => save.mutate(undefined)}>
          Guardar abono
        </Button>
      </div>
    </div>
  )
}

function Checkout({ a, done }: { a: AppointmentSummary; done: () => void }) {
  if (a.complimentary) return <GiftCheckout a={a} done={done} />
  return <PaidCheckout a={a} done={done} />
}

/** Closing a gift appointment: no payment is recorded. */
function GiftCheckout({ a, done }: { a: AppointmentSummary; done: () => void }) {
  const save = useAction(() => api(`admin/appointments/${a.id}/checkout`, { body: { parts: [], tip: 0, note: '' } }), { success: 'Cita terminada 🎁', onSuccess: done })
  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col gap-1 text-[15px]">
        <p className="font-semibold">Esta cita es de obsequio 🎁</p>
        <p className="text-muted">
          No se registra ningún cobro{a.expectedTotal ? ` (regalas ${formatMoney(a.expectedTotal)})` : ''}. Queda en el historial de {a.clientName.split(' ')[0]} y en Dinero aparece como obsequio, sin
          sumar a tus ganancias.
        </p>
      </Card>
      <div className="flex gap-2">
        <Button variant="ghost" onClick={done}>
          Volver
        </Button>
        <Button className="flex-1" size="lg" icon={<Gift className="size-5" />} loading={save.isPending} onClick={() => save.mutate(undefined)}>
          Terminar cita
        </Button>
      </div>
    </div>
  )
}

function PaidCheckout({ a, done }: { a: AppointmentSummary; done: () => void }) {
  const { data } = useBootstrap()
  const client = useClient(a.clientId)
  const depositPaid = a.depositStatus === 'received' ? (a.depositAmount ?? 0) : 0
  const due = a.expectedTotal == null ? null : Math.max(0, a.expectedTotal - depositPaid)
  const [amount, setAmount] = useState<number | null>(due)
  const [method, setMethod] = useState<PaymentMethod>('cash')
  const [split, setSplit] = useState(false)
  const [amount2, setAmount2] = useState<number | null>(null)
  const [method2, setMethod2] = useState<PaymentMethod>('nequi')
  const [tip, setTip] = useState<number | null>(null)
  const [note, setNote] = useState('')

  const loyalty = data?.settings.loyalty
  const visits = client.data?.visits ?? 0
  const rewardNow = loyalty?.enabled && loyalty.everyN > 0 && (visits + 1) % loyalty.everyN === 0
  const rewardText = loyalty ? (loyalty.rewardType === 'percent' ? `${loyalty.rewardValue}% de descuento` : `${formatMoney(loyalty.rewardValue)} de descuento`) : ''

  const parts = [{ amount: amount ?? 0, method }, ...(split ? [{ amount: amount2 ?? 0, method: method2 }] : [])]
  const save = useAction(() => api(`admin/appointments/${a.id}/checkout`, { body: { parts, tip: tip ?? 0, note } }), { success: 'Cobro guardado. ¡Cita terminada!', onSuccess: done })
  const total = parts.reduce((s, p) => s + p.amount, 0) + (tip ?? 0)

  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col gap-1 text-sm">
        <p className="flex justify-between">
          <span>Precio de la cita</span> <span>{formatMoney(a.expectedTotal)}</span>
        </p>
        {depositPaid > 0 && (
          <p className="flex justify-between text-sage">
            <span>Abono ya recibido</span> <span>− {formatMoney(depositPaid)}</span>
          </p>
        )}
        {due != null && (
          <p className="flex justify-between font-semibold">
            <span>Por cobrar</span> <span>{formatMoney(due)}</span>
          </p>
        )}
      </Card>
      <div className="grid grid-cols-[1fr_auto] gap-2">
        <WhatsAppButton template="paymentRequest" phone={a.clientPhone} clientName={a.clientName} appointment={a} label="Enviar datos de pago" variant="secondary" block />
        <ShareQrButton text="Datos para pagar — Tatiana Arias 💅🏻" />
      </div>
      {rewardNow && (
        <p className="rounded-2xl bg-sand/30 px-4 py-3 text-sm font-medium">
          🎁 Esta es la visita #{visits + 1} de {a.clientName}: le toca su premio de fidelidad ({rewardText}).
        </p>
      )}
      <Field label="Te pagó" htmlFor="co-amount" hint="Puedes cambiarlo si hiciste descuento o cobraste algo extra.">
        <MoneyInput id="co-amount" value={amount} onChange={setAmount} />
      </Field>
      <Field label="Método" htmlFor="co-method">
        <Picker id="co-method" label="Método de pago" value={method} onChange={setMethod} options={methodOptions} />
      </Field>
      <Toggle checked={split} onChange={setSplit} label="Pagó con dos métodos" />
      {split && (
        <div className="grid grid-cols-2 gap-2">
          <MoneyInput value={amount2} onChange={setAmount2} />
          <Picker label="Segundo método" value={method2} onChange={setMethod2} options={methodOptions} />
        </div>
      )}
      <Field label="Propina (opcional)" htmlFor="co-tip">
        <MoneyInput id="co-tip" value={tip} onChange={setTip} />
      </Field>
      <Field label="Nota (opcional)" htmlFor="co-note">
        <TextInput id="co-note" value={note} onChange={e => setNote(e.target.value)} placeholder="Ej.: descuento por cumpleaños" />
      </Field>
      <div className="flex gap-2">
        <Button variant="ghost" onClick={done}>
          Volver
        </Button>
        <Button className="flex-1" size="lg" disabled={amount == null} loading={save.isPending} onClick={() => save.mutate(undefined)}>
          Cobrar {formatMoney(total)}
        </Button>
      </div>
    </div>
  )
}

/** Photos of the finished design: stay in the client's history and can be shared to the public gallery. */
function ResultPhotos({ a }: { a: AppointmentSummary }) {
  const key = ['appointment-photos', a.id]
  const all = useQuery({ queryKey: key, queryFn: () => api<AppointmentPhoto[]>(`admin/appointments/${a.id}/photos`) })
  const photos = { ...all, data: all.data?.filter(p => p.kind === 'result') }
  const invalidate = [key, ['client', a.clientId]]
  const remove = useAction((id: string) => api(`admin/appointment-photos/${id}`, { method: 'DELETE' }), { success: 'Foto borrada', invalidate })
  const share = useAction((id: string) => api(`admin/appointment-photos/${id}/to-gallery`, { body: {} }), { success: 'Foto agregada a tu galería', invalidate: [galleryKey, ['public-catalog']] })
  return (
    <section className="flex flex-col gap-2">
      <p className="px-1 text-sm font-semibold text-muted">Fotos del resultado</p>
      {photos.isPending ? (
        <div className="grid grid-cols-3 gap-2">
          <Skeleton className="aspect-[4/5]" />
        </div>
      ) : (
        !!photos.data?.length && (
          <ul className="grid grid-cols-3 gap-2">
            {photos.data.map(p => (
              <li key={p.id} className="flex flex-col gap-1">
                <a href={photoUrl(p.key, 'full')} target="_blank" rel="noopener" aria-label="Ver foto en grande">
                  <Thumb src={photoUrl(p.key, 'thumb')} alt={`Resultado de ${a.clientName}`} busy={(remove.isPending && remove.variables === p.id) || (share.isPending && share.variables === p.id)} />
                </a>
                <div className="flex justify-center gap-1">
                  <IconButtonSmall label="Agregar a mi galería" disabled={share.isPending} onClick={() => share.mutate(p.id)}>
                    <Images className="size-4" />
                  </IconButtonSmall>
                  <IconButtonSmall label="Borrar foto" disabled={remove.isPending} onClick={() => remove.mutate(p.id)}>
                    <Trash2 className="size-4 text-danger" />
                  </IconButtonSmall>
                </div>
              </li>
            ))}
          </ul>
        )
      )}
      <PhotoUploadButton path={`admin/appointments/${a.id}/photos`} invalidate={invalidate} label="Agregar foto del resultado" variant="secondary" />
    </section>
  )
}

/** Designs the client sent (from WhatsApp, Instagram…), saved with the appointment. Only Tatiana sees them. */
function ReferencePhotos({ a }: { a: AppointmentSummary }) {
  const key = ['appointment-photos', a.id]
  const all = useQuery({ queryKey: key, queryFn: () => api<AppointmentPhoto[]>(`admin/appointments/${a.id}/photos`) })
  const photos = all.data?.filter(p => p.kind === 'reference')
  const invalidate = [key, ['calendar'], ['today']]
  const remove = useAction((id: string) => api(`admin/appointment-photos/${id}`, { method: 'DELETE' }), { success: 'Foto borrada', invalidate })
  return (
    <section className="flex flex-col gap-2">
      <p className="px-1 text-sm font-semibold text-muted">Diseño que quiere (fotos que te envió)</p>
      {all.isPending ? (
        <div className="grid grid-cols-3 gap-2">
          <Skeleton className="aspect-[4/5]" />
        </div>
      ) : (
        !!photos?.length && (
          <ul className="grid grid-cols-3 gap-2">
            {photos.map(p => (
              <li key={p.id} className="flex flex-col gap-1">
                <a href={photoUrl(p.key, 'full')} target="_blank" rel="noopener" aria-label="Ver foto en grande">
                  <Thumb src={photoUrl(p.key, 'thumb')} alt={`Diseño que quiere ${a.clientName}`} busy={remove.isPending && remove.variables === p.id} />
                </a>
                <div className="flex justify-center">
                  <IconButtonSmall label="Borrar foto" disabled={remove.isPending} onClick={() => remove.mutate(p.id)}>
                    <Trash2 className="size-4 text-danger" />
                  </IconButtonSmall>
                </div>
              </li>
            ))}
          </ul>
        )
      )}
      <PhotoUploadButton
        path={`admin/appointments/${a.id}/photos?kind=reference`}
        invalidate={invalidate}
        label={photos?.length ? 'Agregar otra foto' : 'Guardar foto del diseño'}
        variant="secondary"
      />
    </section>
  )
}

function IconButtonSmall({ label, children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button type="button" aria-label={label} title={label} {...rest} className="grid size-9 place-items-center rounded-full bg-surface ring-1 ring-nude disabled:opacity-40">
      {children}
    </button>
  )
}

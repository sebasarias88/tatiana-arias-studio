import { useEffect, useState } from 'react'
import { decideDeposit } from '@shared/deposits'
import { formatDuration, formatLongDate, formatMoney, formatTime } from '@shared/format'
import { localDay } from '@shared/time'
import type { AppointmentSummary, ClientListItem } from '@shared/types'
import { api } from '@/lib/api'
import { useAction, useBootstrap } from '@/lib/queries'
import { Button, Field, MoneyInput, Sheet, TextArea, Toggle } from '@/components/ui'
import { ClientPicker, DayTimePicker, ServiceChips, servicesSummary } from './pickers'

export interface NewAppointmentPreset {
  client?: ClientListItem
  startsAt?: string
}

export function NewAppointmentSheet({ preset, onClose }: { preset: NewAppointmentPreset | null; onClose: () => void }) {
  const { data } = useBootstrap()
  const [client, setClient] = useState<ClientListItem | null>(null)
  const [serviceIds, setServiceIds] = useState<string[]>([])
  const [startsAt, setStartsAt] = useState<string | null>(null)
  const [force, setForce] = useState(false)
  const [note, setNote] = useState('')
  const [confirmed, setConfirmed] = useState(true)
  const [deposit, setDeposit] = useState<{ required: boolean; amount: number | null } | null>(null)

  // Reset every time the sheet opens.
  useEffect(() => {
    if (!preset) return
    setClient(preset.client ?? null)
    setServiceIds([])
    setStartsAt(preset.startsAt ?? null)
    setForce(false)
    setNote('')
    setConfirmed(true)
    setDeposit(null)
  }, [preset])

  const summary = servicesSummary(data?.services ?? [], serviceIds)

  // Suggested deposit from the rules; Tatiana can switch it.
  const suggested =
    data && client && startsAt && summary.hasMain
      ? decideDeposit({ settings: data.settings.deposits, day: localDay(startsAt), clientRule: client.depositRule, clientNoShows: client.noShows, serviceRules: summary.list.map(s => s.depositRule), total: summary.total })
      : null
  const effectiveDeposit = deposit ?? (suggested ? { required: suggested.required, amount: suggested.amount } : { required: false, amount: null })

  const create = useAction(
    () =>
      api<AppointmentSummary>('admin/appointments', {
        body: { clientId: client?.id, serviceIds, startsAt, note, confirmed, deposit: effectiveDeposit, force },
      }),
    { success: a => `Cita guardada: ${a.clientName}, ${formatTime(a.startsAt)}`, onSuccess: () => onClose() },
  )

  const ready = !!client && summary.hasMain && !!startsAt
  return (
    <Sheet
      open={!!preset}
      onClose={onClose}
      title="Nueva cita"
      wide
      footer={
        <div className="flex flex-col gap-2">
          {ready && (
            <p className="text-center text-sm text-muted">
              {client!.name} · {formatLongDate(startsAt!)}, {formatTime(startsAt!)} · {formatDuration(summary.duration)} · {formatMoney(summary.total)}
            </p>
          )}
          <Button size="lg" block disabled={!ready} loading={create.isPending} onClick={() => create.mutate(undefined)}>
            Guardar cita
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-6">
        <section>
          <h3 className="mb-2 font-semibold">1. Clienta</h3>
          <ClientPicker value={client} onChange={setClient} />
        </section>
        <section>
          <h3 className="mb-2 font-semibold">2. Servicios</h3>
          <ServiceChips
            selected={serviceIds}
            onChange={ids => {
              setServiceIds(ids)
              if (!force) setStartsAt(null)
            }}
          />
          {serviceIds.length > 0 && !summary.hasMain && <p className="mt-2 text-sm text-danger">Los adicionales van con un servicio principal.</p>}
        </section>
        <section>
          <h3 className="mb-2 font-semibold">3. Día y hora</h3>
          <DayTimePicker serviceIds={summary.hasMain ? serviceIds : []} value={startsAt} onChange={setStartsAt} force={force} onForce={setForce} />
        </section>
        <section className="flex flex-col gap-3">
          <h3 className="font-semibold">4. Detalles</h3>
          <Toggle checked={confirmed} onChange={setConfirmed} label="Cita confirmada" description="Apágalo si aún esperas que la clienta confirme." />
          <Toggle
            checked={effectiveDeposit.required}
            onChange={v => setDeposit({ required: v, amount: v ? (effectiveDeposit.amount ?? data?.settings.deposits.value ?? null) : null })}
            label="Pedir abono"
            description={suggested ? suggested.reason : 'Según tus reglas de abono'}
          />
          {effectiveDeposit.required && (
            <Field label="Valor del abono" htmlFor="dep-amount">
              <MoneyInput id="dep-amount" value={effectiveDeposit.amount} onChange={v => setDeposit({ required: true, amount: v })} />
            </Field>
          )}
          <Field label="Nota (solo la ves tú)" htmlFor="appt-note">
            <TextArea id="appt-note" value={note} onChange={e => setNote(e.target.value)} placeholder="Ej.: quiere el diseño de la foto" />
          </Field>
        </section>
      </div>
    </Sheet>
  )
}

import { ImagePlus, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { decideDeposit } from '@shared/deposits'
import { formatDuration, formatLongDate, formatMoney, formatShortDate, formatTime } from '@shared/format'
import { localDay } from '@shared/time'
import type { PaymentMethod } from '@shared/types'
import type { AppointmentSummary, ClientListItem } from '@shared/types'
import { api, errorMessage } from '@/lib/api'
import { uploadPhoto } from '@/lib/upload'
import { useToast } from '@/components/toast'
import { useAction, useBootstrap } from '@/lib/queries'
import { Button, Field, MoneyInput, Picker, Segmented, Sheet, TextArea, Toggle } from '@/components/ui'
import { methodOptions } from './status'
import { ClientPicker, DayTimePicker, PastDayTimePicker, ServiceChips, servicesSummary, CustomServices, customPayload, type CustomDraft } from './pickers'

export interface NewAppointmentPreset {
  client?: ClientListItem
  startsAt?: string
}

export function NewAppointmentSheet({ preset, onClose }: { preset: NewAppointmentPreset | null; onClose: () => void }) {
  const { data } = useBootstrap()
  // "past": she already served the client and writes it down afterwards (for her accounts).
  const [mode, setMode] = useState<'book' | 'past'>('book')
  const [paid, setPaid] = useState<number | null>(null)
  const [method, setMethod] = useState<PaymentMethod>('cash')
  const [client, setClient] = useState<ClientListItem | null>(null)
  const [serviceIds, setServiceIds] = useState<string[]>([])
  const [custom, setCustom] = useState<CustomDraft[]>([])
  const [startsAt, setStartsAt] = useState<string | null>(null)
  const [force, setForce] = useState(false)
  const [note, setNote] = useState('')
  const [confirmed, setConfirmed] = useState(true)
  const [gift, setGift] = useState(false)
  const [deposit, setDeposit] = useState<{ required: boolean; amount: number | null } | null>(null)
  // Designs the client sent: kept here until the appointment exists, then optimized and uploaded.
  const [refs, setRefs] = useState<{ file: File; url: string }[]>([])
  const [uploading, setUploading] = useState<{ done: number; total: number } | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const toast = useToast()

  // Reset every time the sheet opens.
  useEffect(() => {
    if (!preset) return
    setMode('book')
    setPaid(null)
    setMethod('cash')
    setClient(preset.client ?? null)
    setServiceIds([])
    setStartsAt(preset.startsAt ?? null)
    setForce(false)
    setNote('')
    setConfirmed(true)
    setGift(false)
    setCustom([])
    setDeposit(null)
    setRefs(old => {
      old.forEach(r => URL.revokeObjectURL(r.url))
      return []
    })
  }, [preset])

  function addRefs(files: FileList | null) {
    if (!files?.length) return
    const added = [...files].filter(f => f.type.startsWith('image/')).map(file => ({ file, url: URL.createObjectURL(file) }))
    setRefs(old => [...old, ...added].slice(0, 10))
    if (fileInput.current) fileInput.current.value = ''
  }

  const summary = servicesSummary(data?.services ?? [], serviceIds, custom)

  // Suggested deposit from the rules; Tatiana can switch it.
  const suggested =
    data && client && startsAt && summary.hasMain
      ? decideDeposit({
          settings: data.settings.deposits,
          day: localDay(startsAt),
          clientRule: client.depositRule,
          clientNoShows: client.noShows,
          serviceRules: summary.list.map(s => s.depositRule),
          total: summary.total,
        })
      : null
  const past = mode === 'past'
  const effectiveDeposit = deposit ?? (suggested ? { required: suggested.required, amount: suggested.amount } : { required: false, amount: null })

  const create = useAction(
    async () => {
      if (past) {
        return api<AppointmentSummary>('admin/appointments', {
          body: { clientId: client?.id, serviceIds, customServices: customPayload(custom), startsAt, note, complimentary: gift, past: { amount: paid ?? summary.total, method } },
        })
      }
      const a = await api<AppointmentSummary>('admin/appointments', {
        body: {
          clientId: client?.id,
          serviceIds,
          customServices: customPayload(custom),
          startsAt,
          note,
          confirmed,
          deposit: gift ? { required: false, amount: null } : effectiveDeposit,
          force,
          complimentary: gift,
        },
      })
      // The appointment is saved; a photo that fails is reported but doesn't undo it.
      for (const [i, r] of refs.entries()) {
        setUploading({ done: i, total: refs.length })
        try {
          await uploadPhoto(`admin/appointments/${a.id}/photos?kind=reference`, r.file)
        } catch (e) {
          toast(errorMessage(e), 'error')
        }
      }
      setUploading(null)
      return a
    },
    {
      success: a => (a.status === 'completed' ? `Cita registrada: ${a.clientName}, ${formatShortDate(a.startsAt)}` : `Cita guardada: ${a.clientName}, ${formatTime(a.startsAt)}`),
      onSuccess: () => onClose(),
    },
  )

  const ready = !!client && summary.hasMain && !!startsAt && (!past || (new Date(startsAt).getTime() <= Date.now() && (gift || (paid ?? summary.total) != null)))
  return (
    <Sheet
      open={!!preset}
      onClose={onClose}
      title={past ? 'Registrar cita pasada' : 'Nueva cita'}
      wide
      footer={
        <div className="flex flex-col gap-2">
          {ready && (
            <p className="text-center text-sm text-muted">
              {client!.name} · {formatLongDate(startsAt!)}, {formatTime(startsAt!)} · {formatDuration(summary.duration)} ·{' '}
              {gift ? 'Obsequio 🎁' : formatMoney(past ? (paid ?? summary.total) : summary.total)}
            </p>
          )}
          <Button size="lg" block disabled={!ready} loading={create.isPending} onClick={() => create.mutate(undefined)}>
            {past ? 'Guardar cita atendida' : 'Guardar cita'}
          </Button>
          {uploading && (
            <p role="status" className="text-center text-sm text-muted">
              Guardando fotos del diseño {Math.min(uploading.done + 1, uploading.total)} de {uploading.total}…
            </p>
          )}
        </div>
      }
    >
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <Segmented
            label="Tipo de cita"
            value={mode}
            onChange={m => {
              setMode(m)
              setStartsAt(null)
              setForce(false)
            }}
            options={[
              { value: 'book', label: 'Agendar' },
              { value: 'past', label: 'Ya la atendí' },
            ]}
          />
          {past && (
            <p className="text-sm text-muted">
              Para apuntar una cita de otro día que no registraste (por ejemplo, una clienta que llegó ayer). Queda como terminada y el pago cuenta en el día de la cita.
            </p>
          )}
        </div>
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
          <div className="mt-4">
            <CustomServices
              value={custom}
              onChange={v => {
                setCustom(v)
                if (!force) setStartsAt(null)
              }}
            />
          </div>
        </section>
        <section>
          <h3 className="mb-2 font-semibold">{past ? '3. ¿Cuándo la atendiste?' : '3. Día y hora'}</h3>
          {past ? (
            <PastDayTimePicker key={preset ? 'open' : 'closed'} value={startsAt} onChange={setStartsAt} />
          ) : (
            <DayTimePicker serviceIds={summary.hasMain ? serviceIds : []} extraMin={summary.customMin} value={startsAt} onChange={setStartsAt} force={force} onForce={setForce} />
          )}
        </section>
        <section className="flex flex-col gap-3">
          <h3 className="font-semibold">{past ? '4. Cobro' : '4. Detalles'}</h3>
          {!past && <Toggle checked={confirmed} onChange={setConfirmed} label="Cita confirmada" description="Apágalo si aún esperas que la clienta confirme." />}
          <Toggle
            checked={gift}
            onChange={setGift}
            label="Es de obsequio 🎁"
            description={gift ? 'No se cobra y no cuenta en tus ganancias. Igual queda en el historial de la clienta.' : 'Actívalo si no le vas a cobrar (familia, un regalo, una cortesía).'}
          />
          {past && !gift && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="¿Cuánto te pagó?" htmlFor="past-paid">
                <MoneyInput id="past-paid" value={paid ?? summary.total} onChange={setPaid} />
              </Field>
              <Field label="¿Cómo te pagó?" htmlFor="past-method">
                <Picker id="past-method" label="Método de pago" value={method} onChange={setMethod} options={methodOptions} />
              </Field>
            </div>
          )}
          {!gift && !past && (
            <>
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
            </>
          )}
          <Field label="Nota (solo la ves tú)" htmlFor="appt-note">
            <TextArea id="appt-note" value={note} onChange={e => setNote(e.target.value)} placeholder="Ej.: quiere el diseño de la foto" />
          </Field>
          {!past && (
            <div className="flex flex-col gap-2">
              <p className="text-sm font-semibold">Fotos del diseño (opcional)</p>
              <p className="-mt-1 text-sm text-muted">Las que te mandó la clienta. Solo las ves tú, dentro de la cita.</p>
              {refs.length > 0 && (
                <ul className="grid grid-cols-4 gap-2">
                  {refs.map((r, i) => (
                    <li key={r.url} className="relative">
                      <img src={r.url} alt={`Foto del diseño ${i + 1}`} className="aspect-[4/5] w-full rounded-xl object-cover" />
                      <button
                        type="button"
                        aria-label="Quitar foto"
                        disabled={create.isPending}
                        onClick={() =>
                          setRefs(old => {
                            URL.revokeObjectURL(r.url)
                            return old.filter(x => x !== r)
                          })
                        }
                        className="absolute top-1 right-1 grid size-7 place-items-center rounded-full bg-cream/90 shadow ring-1 ring-nude"
                      >
                        <X className="size-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <input ref={fileInput} type="file" accept="image/*" multiple className="sr-only" tabIndex={-1} aria-hidden onChange={e => addRefs(e.target.files)} />
              {refs.length < 10 && (
                <Button variant="secondary" icon={<ImagePlus className="size-4" />} disabled={create.isPending} onClick={() => fileInput.current?.click()}>
                  {refs.length ? 'Agregar otra foto' : 'Agregar fotos del diseño'}
                </Button>
              )}
            </div>
          )}
        </section>
      </div>
    </Sheet>
  )
}

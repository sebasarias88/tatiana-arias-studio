import { useQuery } from '@tanstack/react-query'
import { Check, UserPlus, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { capitalize, dayToIso, formatLongDate } from '@shared/format'
import { formatPhone } from '@shared/phone'
import { addDays, todayLocal } from '@shared/time'
import type { WaitlistEntry, WaitlistStatus } from '@shared/types'
import { api } from '@/lib/api'
import { useAction } from '@/lib/queries'
import { WhatsAppButton } from '@/lib/whatsapp'
import { Button, Card, cx, EmptyState, ErrorBox, Field, Picker, SectionTitle, Sheet, SkeletonList, TextArea, TextInput } from '@/components/ui'
import { SubPage } from './More'

/*
 * People waiting for a full day. When the day frees up, the entry shows "Hay espacio" and
 * Tatiana writes to them with one tap (WhatsApp with the message ready).
 */

const waitKeys = [['waitlist'], ['today']]
export const useWaitlist = () => useQuery({ queryKey: ['waitlist'], queryFn: () => api<WaitlistEntry[]>('admin/waitlist') })

export function WaitlistPage() {
  const { data, isPending, isError, refetch } = useWaitlist()
  const [adding, setAdding] = useState(false)
  const groups = useMemo(() => {
    const map = new Map<string, WaitlistEntry[]>()
    for (const w of data ?? []) map.set(w.day, [...(map.get(w.day) ?? []), w])
    return [...map.entries()]
  }, [data])

  return (
    <SubPage wide title="Lista de espera" intro="Personas que querían un día lleno. Si alguien cancela, aquí ves a quién avisarle.">
      <Button icon={<UserPlus className="size-4" />} onClick={() => setAdding(true)}>
        Anotar a alguien
      </Button>
      {isPending ? (
        <SkeletonList rows={4} />
      ) : isError ? (
        <ErrorBox message="No se pudo cargar la lista de espera." onRetry={() => refetch()} />
      ) : !groups.length ? (
        <EmptyState title="Nadie está esperando">Cuando un día se llena, en tu página aparece la opción de anotarse. También puedes anotar a alguien que te escriba.</EmptyState>
      ) : (
        groups.map(([day, list]) => (
          <section key={day}>
            <SectionTitle>{capitalize(formatLongDate(dayToIso(day)))}</SectionTitle>
            <ul className="flex flex-col gap-2 lg:grid lg:grid-cols-2 lg:gap-3">
              {list.map(w => (
                <li key={w.id}>
                  <WaitlistItem entry={w} />
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
      {adding && <AddSheet onClose={() => setAdding(false)} />}
    </SubPage>
  )
}

export function WaitlistItem({ entry: w, compact }: { entry: WaitlistEntry; compact?: boolean }) {
  const [pending, setPending] = useState<WaitlistStatus | null>(null)
  const update = useAction((status: WaitlistStatus) => api(`admin/waitlist/${w.id}`, { method: 'PATCH', body: { status } }), {
    invalidate: waitKeys,
    success: s => (s === 'booked' ? 'Marcada como agendada' : s === 'closed' ? 'Quitada de la lista' : ''),
  })
  const set = (s: WaitlistStatus) => {
    setPending(s)
    update.mutate(s)
  }
  return (
    <Card className={cx('flex flex-col gap-3 !p-3', w.hasSpace && w.status === 'waiting' && '!ring-sage/60')}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-semibold">{w.name}</p>
          <p className="truncate text-sm text-muted">
            {compact ? `${capitalize(formatLongDate(dayToIso(w.day)))} · ` : ''}
            {formatPhone(w.phone)}
            {w.services.length ? ` · ${w.services.join(' + ')}` : ''}
          </p>
          {w.note && <p className="mt-0.5 text-sm">“{w.note}”</p>}
        </div>
        <span className={cx('shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold', w.hasSpace ? 'bg-sage/15 text-sage' : 'bg-blush text-muted')}>
          {w.status === 'notified' ? 'Ya le avisaste' : w.hasSpace ? 'Hay espacio' : 'Esperando'}
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        <WhatsAppButton
          size="sm"
          template="waitlist"
          phone={w.phone}
          clientName={w.name}
          clientId={w.clientId ?? undefined}
          day={w.day}
          label="Avisarle"
          sent={w.status === 'notified'}
          onSent={() => w.status === 'waiting' && update.mutate('notified')}
        />
        <Button size="sm" variant="secondary" icon={<Check className="size-4" />} disabled={update.isPending && pending !== 'booked'} loading={update.isPending && pending === 'booked'} onClick={() => set('booked')}>
          Ya agendó
        </Button>
        <Button size="sm" variant="ghost" icon={<X className="size-4" />} disabled={update.isPending && pending !== 'closed'} loading={update.isPending && pending === 'closed'} onClick={() => set('closed')}>
          Quitar
        </Button>
      </div>
    </Card>
  )
}

function AddSheet({ onClose }: { onClose: () => void }) {
  const today = todayLocal()
  const days = useMemo(
    () => Array.from({ length: 60 }, (_, i) => addDays(today, i)).map(d => ({ value: d, label: capitalize(formatLongDate(dayToIso(d))) })),
    [today],
  )
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [day, setDay] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const add = useAction(() => api('admin/waitlist', { body: { name, phone, day, note } }), { invalidate: waitKeys, success: 'Anotada en la lista de espera', onSuccess: onClose })
  return (
    <Sheet
      open
      onClose={onClose}
      title="Anotar en lista de espera"
      footer={
        <Button block size="lg" disabled={!day} loading={add.isPending} onClick={() => add.mutate(undefined)}>
          Anotar
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Nombre" htmlFor="wa-name">
          <TextInput id="wa-name" value={name} onChange={e => setName(e.target.value)} autoComplete="off" />
        </Field>
        <Field label="WhatsApp" htmlFor="wa-phone">
          <TextInput id="wa-phone" type="tel" inputMode="tel" value={phone} onChange={e => setPhone(e.target.value)} autoComplete="off" placeholder="300 123 4567" />
        </Field>
        <Field label="Día que quiere" htmlFor="wa-day">
          <Picker id="wa-day" label="Día que quiere" value={day} onChange={setDay} options={days} placeholder="Elegir día…" />
        </Field>
        <Field label="Nota (opcional)" htmlFor="wa-note">
          <TextArea id="wa-note" rows={2} value={note} onChange={e => setNote(e.target.value)} placeholder="Ej.: solo puede en la tarde" />
        </Field>
      </div>
    </Sheet>
  )
}

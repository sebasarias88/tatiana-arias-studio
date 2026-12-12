import { CalendarClock, Check } from 'lucide-react'
import { useState } from 'react'
import { capitalize, dayToIso, formatLongDate } from '@shared/format'
import { api, errorMessage } from '@/lib/api'
import { Button, Field, Sheet, TextArea, TextInput } from '@/components/ui'
import { track } from './track'

/** Public form to join the waitlist for a day that is full. */
export function WaitlistSheet({ day, serviceIds, onClose }: { day: string; serviceIds: string[]; onClose: () => void }) {
  const [name, setName] = useState(() => safeGet('tae-name'))
  const [phone, setPhone] = useState(() => safeGet('tae-phone'))
  const [note, setNote] = useState('')
  const [website, setWebsite] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const dayText = formatLongDate(dayToIso(day))

  async function submit() {
    setError(null)
    setLoading(true)
    try {
      await api('public/waitlist', { body: { name, phone, day, serviceIds, note, website } })
      track('waitlist_join', day)
      try {
        localStorage.setItem('tae-name', name)
        localStorage.setItem('tae-phone', phone)
      } catch {
        // Private mode: remembering the name is only a convenience.
      }
      setDone(true)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setLoading(false)
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={done ? '¡Listo, quedaste anotada!' : 'Lista de espera'}
      footer={
        done ? (
          <Button block size="lg" onClick={onClose}>
            Entendido
          </Button>
        ) : (
          <Button block size="lg" icon={<CalendarClock className="size-5" />} loading={loading} disabled={!name.trim() || phone.replace(/\D/g, '').length < 10} onClick={submit}>
            Anotarme
          </Button>
        )
      }
    >
      {done ? (
        <div className="flex flex-col items-center gap-3 py-4 text-center">
          <span className="grid size-14 place-items-center rounded-full bg-sage/15 text-sage">
            <Check className="size-7" />
          </span>
          <p>
            Si se libera un espacio el <strong>{dayText}</strong>, Tatiana te escribe por WhatsApp.
          </p>
          <p className="text-sm text-muted">Mientras tanto, puedes reservar otro día que sí tenga espacio.</p>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <p className="rounded-2xl bg-blush px-4 py-3 text-sm">
            <strong>{capitalize(dayText)}</strong> está lleno. Déjanos tus datos y, si alguien cancela, Tatiana te avisa por WhatsApp.
          </p>
          <Field label="Tu nombre" htmlFor="wl-name">
            <TextInput id="wl-name" autoComplete="name" value={name} onChange={e => setName(e.target.value)} />
          </Field>
          <Field label="Tu WhatsApp" htmlFor="wl-phone">
            <TextInput id="wl-phone" type="tel" inputMode="tel" autoComplete="tel-national" placeholder="300 123 4567" value={phone} onChange={e => setPhone(e.target.value)} />
          </Field>
          <Field label="¿A qué hora te sirve? (opcional)" htmlFor="wl-note">
            <TextArea id="wl-note" rows={2} value={note} onChange={e => setNote(e.target.value)} placeholder="Ej.: en la tarde, después de las 3" />
          </Field>
          {/* Honeypot: invisible for people, bots fill it. */}
          <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden value={website} onChange={e => setWebsite(e.target.value)} className="absolute -left-[9999px] h-0 w-0 opacity-0" />
          {error && (
            <p role="alert" className="rounded-2xl bg-danger/10 px-4 py-3 text-sm text-danger">
              {error}
            </p>
          )}
        </div>
      )}
    </Sheet>
  )
}

function safeGet(key: string) {
  try {
    return localStorage.getItem(key) ?? ''
  } catch {
    return ''
  }
}

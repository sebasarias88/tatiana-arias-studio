import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { BellRing, Share, SquarePlus } from 'lucide-react'
import { useState } from 'react'
import type { NotificationSettings } from '@shared/types'
import { api, errorMessage } from '@/lib/api'
import { disablePush, enablePush, pushState, type PushState } from '@/lib/push'
import { useAction, useBootstrap, useSaveSetting } from '@/lib/queries'
import { useToast } from '@/components/toast'
import { Button, Card, SectionTitle, Skeleton, Toggle } from '@/components/ui'
import { SubPage } from './More'

export const usePushState = () => useQuery({ queryKey: ['push-state'], queryFn: pushState, staleTime: 30_000 })

const labels: Record<keyof NotificationSettings, { label: string; hint: string }> = {
  newBooking: { label: 'Nueva reserva en línea', hint: 'Apenas una clienta separa su cita' },
  cancelled: { label: 'Una clienta cancela', hint: 'Para que sepas que se liberó el espacio' },
  waitlist: { label: 'Lista de espera', hint: 'Alguien se anota, o se libera un día que alguien esperaba' },
  morningSummary: { label: 'Resumen de la mañana', hint: '7 a. m.: cuántas citas tienes hoy' },
  pendingReminder: { label: 'Reservas sin confirmar', hint: '10 a. m., 2 p. m. y 6 p. m., solo si hay pendientes' },
  eveningReminder: { label: 'Recordatorios de mañana', hint: '6 p. m.: avisa si faltan recordatorios por enviar' },
}

/** Big call to action shown at the top of "Hoy" until notifications are on. */
export function EnablePushCard() {
  const state = usePushState()
  if (!state.data || state.data === 'on' || state.data === 'unsupported') return null
  return (
    <Card className="flex items-start gap-3 !bg-wine text-white ring-0">
      <BellRing className="mt-0.5 size-6 shrink-0" />
      <div className="flex-1">
        <p className="font-semibold">Activa las notificaciones</p>
        <p className="text-sm text-white/85">Te suena el celular apenas alguien reserva, sin tener que abrir la app.</p>
        <Link to="/app/mas/notificaciones" className="mt-3 inline-flex h-10 items-center rounded-full bg-white px-4 text-sm font-semibold text-wine">
          Activar
        </Link>
      </div>
    </Card>
  )
}

export function NotificationsPage() {
  const state = usePushState()
  const qc = useQueryClient()
  const toast = useToast()
  const boot = useBootstrap()
  const save = useSaveSetting('notifications')
  const [busy, setBusy] = useState(false)
  const [savingKey, setSavingKey] = useState<keyof NotificationSettings | null>(null)
  const test = useAction(() => api<{ sent: number }>('admin/push/test', { body: {} }), { success: 'Enviada: debería sonar en unos segundos', invalidate: [] })

  async function run(fn: () => Promise<void>, ok: string) {
    setBusy(true)
    try {
      await fn()
      toast(ok)
    } catch (e) {
      toast(errorMessage(e), 'error')
    } finally {
      await qc.invalidateQueries({ queryKey: ['push-state'] })
      setBusy(false)
    }
  }

  const s: PushState | undefined = state.data
  const prefs = boot.data?.settings.notifications
  return (
    <SubPage title="Notificaciones" intro="Para que te suene el celular con cada reserva, sin tener que entrar a la app.">
      {state.isPending ? (
        <Skeleton className="h-36" />
      ) : s === 'needs-install' ? (
        <Card className="flex flex-col gap-3">
          <p className="font-semibold">Primero instala la app en tu iPhone</p>
          <p className="text-sm text-muted">En iPhone las notificaciones solo funcionan con la app agregada a la pantalla de inicio.</p>
          <ol className="flex flex-col gap-2 text-sm">
            <li>
              1. Abre esta página en <strong>Safari</strong>.
            </li>
            <li>
              2. Toca <strong>Compartir</strong> <Share className="inline size-4" /> → <strong>Agregar a inicio</strong> <SquarePlus className="inline size-4" />.
            </li>
            <li>3. Abre la app desde el ícono “Tatiana Arias” y vuelve a esta pantalla (Más → Notificaciones).</li>
          </ol>
        </Card>
      ) : s === 'unsupported' ? (
        <Card>Este navegador no permite notificaciones. En iPhone, usa la app instalada desde Safari (iOS 16.4 o más nuevo).</Card>
      ) : s === 'denied' ? (
        <Card className="flex flex-col gap-2">
          <p className="font-semibold">Las notificaciones están bloqueadas</p>
          <p className="text-sm text-muted">
            Ve a <strong>Ajustes del iPhone → Notificaciones → Tatiana Arias</strong> y activa <strong>Permitir notificaciones</strong> y <strong>Sonidos</strong>. Luego vuelve aquí.
          </p>
        </Card>
      ) : s === 'on' ? (
        <Card className="flex flex-col gap-3 !bg-sage/15">
          <p className="font-semibold">✅ Activadas en este celular</p>
          <p className="text-sm text-muted">
            Para que suenen, revisa en <strong>Ajustes → Notificaciones → Tatiana Arias</strong> que <strong>Sonidos</strong> esté activado. Si tienes el modo Concentración o “No molestar”, agrega la app a las permitidas.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button loading={test.isPending} onClick={() => test.mutate(undefined)}>
              Enviar prueba
            </Button>
            <Button variant="ghost" loading={busy} onClick={() => run(disablePush, 'Notificaciones desactivadas en este celular')}>
              Desactivar
            </Button>
          </div>
        </Card>
      ) : (
        <Card className="flex flex-col gap-3">
          <p className="font-semibold">Actívalas en este celular</p>
          <p className="text-sm text-muted">El iPhone te va a preguntar si permites notificaciones: toca “Permitir”.</p>
          <Button size="lg" icon={<BellRing className="size-5" />} loading={busy} onClick={() => run(enablePush, '¡Listo! Notificaciones activadas')}>
            Activar notificaciones
          </Button>
        </Card>
      )}

      {prefs && (
        <section>
          <SectionTitle>Qué avisos quieres</SectionTitle>
          <Card className="flex flex-col gap-2">
            {(Object.keys(labels) as (keyof NotificationSettings)[]).map(k => (
              <Toggle
                key={k}
                checked={prefs[k]}
                loading={save.isPending && savingKey === k}
                disabled={save.isPending}
                onChange={v => {
                  setSavingKey(k)
                  save.mutate({ ...prefs, [k]: v })
                }}
                label={labels[k].label}
                description={labels[k].hint}
              />
            ))}
          </Card>
        </section>
      )}
    </SubPage>
  )
}

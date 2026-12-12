import { Link, Outlet, useRouterState } from '@tanstack/react-router'
import { CalendarDays, ExternalLink, Home, Menu, Plus, Users, Wallet, WifiOff } from 'lucide-react'
import { createContext, useContext, useEffect, useState } from 'react'
import { cx, Spinner } from '@/components/ui'
import { useAuth, useBootstrap } from '@/lib/queries'
import { Login } from './Login'
import { NewAppointmentSheet, type NewAppointmentPreset } from './NewAppointmentSheet'

const nav = [
  { to: '/app', label: 'Hoy', icon: Home, exact: true },
  { to: '/app/agenda', label: 'Agenda', icon: CalendarDays },
  { to: '/app/clientas', label: 'Clientas', icon: Users },
  { to: '/app/dinero', label: 'Dinero', icon: Wallet },
  { to: '/app/mas', label: 'Más', icon: Menu },
] as const

/** Lets any screen open the "new appointment" sheet (FAB, empty agenda slot, client page). */
const NewAppointmentCtx = createContext<(preset?: NewAppointmentPreset) => void>(() => {})
export const useNewAppointment = () => useContext(NewAppointmentCtx)

function useOnline() {
  const [online, setOnline] = useState(navigator.onLine)
  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    addEventListener('online', on)
    addEventListener('offline', off)
    return () => {
      removeEventListener('online', on)
      removeEventListener('offline', off)
    }
  }, [])
  return online
}

export function AppShell() {
  const auth = useAuth()
  if (auth.isPending)
    return (
      <div role="status" className="grid min-h-dvh place-items-center text-wine">
        <Spinner className="size-6" />
        <span className="sr-only">Cargando…</span>
      </div>
    )
  if (!auth.data?.owner) return <Login setupNeeded={!!auth.data?.setupNeeded} />
  return <SignedIn />
}

function SignedIn() {
  const pathname = useRouterState({ select: s => s.location.pathname })
  const online = useOnline()
  const bootstrap = useBootstrap()
  const [preset, setPreset] = useState<NewAppointmentPreset | null>(null)
  const isActive = (to: string, exact?: boolean) => (exact ? pathname === to || pathname === `${to}/` : pathname.startsWith(to))

  useEffect(() => {
    document.title = 'Tatiana Arias · Agenda'
  }, [])

  return (
    <NewAppointmentCtx.Provider value={p => setPreset(p ?? {})}>
      <div className="min-h-dvh md:pl-60">
        {!online && (
          <div role="status" className="sticky top-0 z-40 flex items-center justify-center gap-2 bg-ink px-4 py-2 text-sm text-white">
            <WifiOff className="size-4" /> Sin conexión. Los cambios no se guardarán hasta que vuelva el internet.
          </div>
        )}

        {/* Desktop sidebar */}
        <aside className="fixed inset-y-0 left-0 hidden w-60 flex-col gap-1 border-r border-nude/70 bg-cream px-4 py-6 md:flex">
          <p className="px-3 pb-6 font-display text-2xl leading-tight font-semibold">
            Tatiana Arias <span className="block text-lg font-medium text-wine italic">Estudio</span>
          </p>
          {nav.map(n => (
            <Link key={n.to} to={n.to} className={cx('flex h-11 items-center gap-3 rounded-full px-4 font-medium', isActive(n.to, 'exact' in n) ? 'bg-blush text-wine' : 'text-ink hover:bg-blush/60')}>
              <n.icon className="size-5" /> {n.label}
            </Link>
          ))}
          <button type="button" onClick={() => setPreset({})} className="mt-4 flex h-12 items-center justify-center gap-2 rounded-full bg-wine font-semibold text-white hover:bg-wine-dark">
            <Plus className="size-5" /> Nueva cita
          </button>
          <a href="/" target="_blank" rel="noopener" className="mt-auto flex h-11 items-center gap-3 rounded-full px-4 text-sm font-medium text-muted hover:bg-blush/60 hover:text-ink">
            <ExternalLink className="size-4" /> Ver mi página
          </a>
        </aside>

        <main className="mx-auto w-full max-w-3xl px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-32 md:px-8 md:pt-8 md:pb-12 lg:max-w-6xl lg:px-12 lg:pt-10">
          <Outlet />
        </main>

        {/* Phone: FAB + bottom navigation */}
        <button
          type="button"
          onClick={() => setPreset({})}
          aria-label="Nueva cita"
          disabled={!bootstrap.data}
          className="fixed right-4 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-30 grid size-14 place-items-center rounded-full bg-wine text-white shadow-lg shadow-wine/25 active:scale-95 md:hidden"
        >
          <Plus className="size-7" />
        </button>
        <nav aria-label="Principal" className="fixed inset-x-0 bottom-0 z-30 border-t border-nude/70 bg-cream/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
          <ul className="mx-auto flex max-w-md">
            {nav.map(n => {
              const active = isActive(n.to, 'exact' in n)
              return (
                <li key={n.to} className="flex-1">
                  <Link to={n.to} aria-current={active ? 'page' : undefined} className={cx('flex h-16 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold', active ? 'text-wine' : 'text-muted')}>
                    <n.icon className={cx('size-6', active && 'stroke-[2.4]')} />
                    {n.label}
                  </Link>
                </li>
              )
            })}
          </ul>
        </nav>
      </div>
      {bootstrap.data && <NewAppointmentSheet preset={preset} onClose={() => setPreset(null)} />}
    </NewAppointmentCtx.Provider>
  )
}

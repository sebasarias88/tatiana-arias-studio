import { cx } from '@/components/ui'
import { Link } from '@tanstack/react-router'
import { ArrowLeft, BarChart3, Bell, CalendarClock, CalendarCog, CreditCard, ChevronRight, Clock, Gift, HardDrive, Images, KeyRound, MessageSquareText, Package, PiggyBank, Smartphone, Sparkles, Store } from 'lucide-react'
import type { ReactNode } from 'react'

const items = [
  { to: '/app/mas/notificaciones', icon: Bell, label: 'Notificaciones', hint: 'Que te suene el celular con cada reserva' },
  { to: '/app/mas/visitas', icon: BarChart3, label: 'Visitas a tu página', hint: 'Cuántas personas entran, de dónde y qué miran' },
  { to: '/app/mas/espera', icon: CalendarClock, label: 'Lista de espera', hint: 'Quién quiere un día que está lleno' },
  { to: '/app/mas/insumos', icon: Package, label: 'Insumos', hint: 'Lo que tienes, cuánto queda y qué comprar' },
  { to: '/app/mas/servicios', icon: Sparkles, label: 'Servicios y precios', hint: 'Lo que ofreces, precios y duración' },
  { to: '/app/mas/galeria', icon: Images, label: 'Fotos y galería', hint: 'Tus trabajos en la página de reservas' },
  { to: '/app/mas/horario', icon: Clock, label: 'Horario y festivos', hint: 'Días y horas en que atiendes' },
  { to: '/app/mas/reservas', icon: CalendarCog, label: 'Reglas de reserva', hint: 'Anticipación, margen entre citas, políticas' },
  { to: '/app/mas/cuentas', icon: CreditCard, label: 'Cuentas de pago', hint: 'Nequi, Daviplata, Bancolombia, llave y QR' },
  { to: '/app/mas/abonos', icon: PiggyBank, label: 'Abonos', hint: 'Cuándo pedir abono y tus datos de pago' },
  { to: '/app/mas/mensajes', icon: MessageSquareText, label: 'Mensajes de WhatsApp', hint: 'Edita los textos que envías' },
  { to: '/app/mas/fidelidad', icon: Gift, label: 'Fidelidad y metas', hint: 'Premio por visitas y meta del mes' },
  { to: '/app/mas/negocio', icon: Store, label: 'Mi negocio', hint: 'Nombre, WhatsApp, dirección, Instagram' },
  { to: '/app/mas/almacenamiento', icon: HardDrive, label: 'Almacenamiento', hint: 'Espacio usado y liberar espacio' },
  { to: '/app/mas/instalar', icon: Smartphone, label: 'Instalar en el celular', hint: 'Tenerla como app en tu iPhone' },
  { to: '/app/mas/cuenta', icon: KeyRound, label: 'Cuenta y copia de seguridad', hint: 'Contraseña, cerrar sesión, descargar datos' },
] as const

export function More() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="font-display text-4xl font-semibold">Más</h1>
      <ul className="flex flex-col overflow-hidden rounded-card bg-surface ring-1 ring-nude/60 lg:grid lg:grid-cols-3 lg:gap-4 lg:overflow-visible lg:bg-transparent lg:ring-0">
        {items.map(i => (
          <li key={i.to} className="border-b border-nude/50 last:border-0 lg:border-0">
            <Link to={i.to} className="flex items-center gap-3 px-4 py-3.5 hover:bg-blush/40 lg:h-full lg:flex-col lg:items-start lg:gap-4 lg:rounded-card lg:bg-surface lg:p-5 lg:ring-1 lg:ring-nude/60 lg:transition-shadow lg:hover:bg-surface lg:hover:shadow-md">
              <span className="grid size-10 place-items-center rounded-full bg-blush text-wine lg:size-11">
                <i.icon className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold lg:text-[17px]">{i.label}</span>
                <span className="block truncate text-sm text-muted lg:mt-1 lg:whitespace-normal">{i.hint}</span>
              </span>
              <ChevronRight className="size-5 text-muted lg:hidden" />
            </Link>
          </li>
        ))}
      </ul>
      <a href="/" target="_blank" rel="noopener" className="text-center text-sm font-semibold text-wine underline lg:hidden">
        Ver mi página de reservas
      </a>
    </div>
  )
}

export function SubPage({ title, children, intro, wide }: { title: string; children: ReactNode; intro?: ReactNode; wide?: boolean }) {
  return (
    <div className={cx('flex flex-col gap-5', !wide && 'lg:mx-auto lg:w-full lg:max-w-3xl')}>
      <Link to="/app/mas" className="flex items-center gap-1 text-sm font-semibold text-wine">
        <ArrowLeft className="size-4" /> Más
      </Link>
      <div>
        <h1 className="font-display text-4xl leading-tight font-semibold">{title}</h1>
        {intro && <p className="mt-1 text-muted">{intro}</p>}
      </div>
      {children}
    </div>
  )
}

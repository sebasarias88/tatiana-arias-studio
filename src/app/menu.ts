import { BarChart3, Bell, CalendarClock, CalendarCog, Clock, CreditCard, Gift, HardDrive, Images, KeyRound, MessageSquareText, Package, PiggyBank, Smartphone, Sparkles, Store } from 'lucide-react'

/** Everything under "Más". On the phone it's a list; on desktop it lives in the sidebar, grouped. */
export const moreItems = [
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

type Item = (typeof moreItems)[number]
const pick = (...paths: Item['to'][]) => paths.map(p => moreItems.find(i => i.to === p)!)

export const sidebarGroups = [
  { label: 'Tu negocio', items: pick('/app/mas/servicios', '/app/mas/galeria', '/app/mas/insumos', '/app/mas/espera', '/app/mas/cuentas', '/app/mas/abonos') },
  { label: 'Tu página y clientas', items: pick('/app/mas/visitas', '/app/mas/notificaciones', '/app/mas/mensajes', '/app/mas/fidelidad') },
  { label: 'Ajustes', items: pick('/app/mas/horario', '/app/mas/reservas', '/app/mas/negocio', '/app/mas/almacenamiento', '/app/mas/instalar', '/app/mas/cuenta') },
]

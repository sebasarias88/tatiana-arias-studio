import { createRootRoute, createRoute, createRouter, lazyRouteComponent, Link, Outlet } from '@tanstack/react-router'
import { Home } from './public/Home'

function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 px-6 text-center">
      <h1 className="font-display text-5xl font-semibold">Página no encontrada</h1>
      <p className="text-muted">El link puede estar incompleto.</p>
      <Link to="/" className="mx-auto inline-flex h-12 items-center rounded-full bg-wine px-6 font-semibold text-white">
        Ir a reservar
      </Link>
    </main>
  )
}

const rootRoute = createRootRoute({ component: Outlet, notFoundComponent: NotFound })

const homeRoute = createRoute({ getParentRoute: () => rootRoute, path: '/', component: Home })
const payRoute = createRoute({ getParentRoute: () => rootRoute, path: '/pagar', component: lazyRouteComponent(() => import('./public/PayPage'), 'PayPage') })
const appointmentRoute = createRoute({ getParentRoute: () => rootRoute, path: '/cita/$token', component: lazyRouteComponent(() => import('./public/AppointmentPage'), 'AppointmentPage') })

const appRoute = createRoute({ getParentRoute: () => rootRoute, path: '/app', component: lazyRouteComponent(() => import('./app/AppShell'), 'AppShell') })
const todayRoute = createRoute({ getParentRoute: () => appRoute, path: '/', component: lazyRouteComponent(() => import('./app/Today'), 'Today') })
const agendaRoute = createRoute({ getParentRoute: () => appRoute, path: '/agenda', component: lazyRouteComponent(() => import('./app/Agenda'), 'Agenda') })
const clientsRoute = createRoute({ getParentRoute: () => appRoute, path: '/clientas', component: lazyRouteComponent(() => import('./app/Clients'), 'Clients') })
const clientRoute = createRoute({ getParentRoute: () => appRoute, path: '/clientas/$id', component: lazyRouteComponent(() => import('./app/ClientDetail'), 'ClientDetail') })
const moneyRoute = createRoute({ getParentRoute: () => appRoute, path: '/dinero', component: lazyRouteComponent(() => import('./app/Money'), 'Money') })
const moreRoute = createRoute({ getParentRoute: () => appRoute, path: '/mas', component: lazyRouteComponent(() => import('./app/More'), 'More') })
const servicesRoute = createRoute({ getParentRoute: () => appRoute, path: '/mas/servicios', component: lazyRouteComponent(() => import('./app/ServicesPage'), 'ServicesPage') })
const galleryRoute = createRoute({ getParentRoute: () => appRoute, path: '/mas/galeria', component: lazyRouteComponent(() => import('./app/GalleryPage'), 'GalleryPage') })
const visitsRoute = createRoute({ getParentRoute: () => appRoute, path: '/mas/visitas', component: lazyRouteComponent(() => import('./app/InsightsPages'), 'VisitsPage') })
const storageRoute = createRoute({ getParentRoute: () => appRoute, path: '/mas/almacenamiento', component: lazyRouteComponent(() => import('./app/InsightsPages'), 'StoragePage') })
const paymentsRoute = createRoute({ getParentRoute: () => appRoute, path: '/mas/cuentas', component: lazyRouteComponent(() => import('./app/PaymentsPage'), 'PaymentsPage') })
const notificationsRoute = createRoute({ getParentRoute: () => appRoute, path: '/mas/notificaciones', component: lazyRouteComponent(() => import('./app/NotificationsPage'), 'NotificationsPage') })
const suppliesRoute = createRoute({ getParentRoute: () => appRoute, path: '/mas/insumos', component: lazyRouteComponent(() => import('./app/SuppliesPage'), 'SuppliesPage') })
const waitlistRoute = createRoute({ getParentRoute: () => appRoute, path: '/mas/espera', component: lazyRouteComponent(() => import('./app/WaitlistPage'), 'WaitlistPage') })
const hoursRoute = createRoute({ getParentRoute: () => appRoute, path: '/mas/horario', component: lazyRouteComponent(() => import('./app/SettingsPages'), 'HoursPage') })
const bookingRoute = createRoute({ getParentRoute: () => appRoute, path: '/mas/reservas', component: lazyRouteComponent(() => import('./app/SettingsPages'), 'BookingPage') })
const depositsRoute = createRoute({ getParentRoute: () => appRoute, path: '/mas/abonos', component: lazyRouteComponent(() => import('./app/SettingsPages'), 'DepositsPage') })
const messagesRoute = createRoute({ getParentRoute: () => appRoute, path: '/mas/mensajes', component: lazyRouteComponent(() => import('./app/SettingsPages'), 'MessagesPage') })
const loyaltyRoute = createRoute({ getParentRoute: () => appRoute, path: '/mas/fidelidad', component: lazyRouteComponent(() => import('./app/SettingsPages'), 'LoyaltyPage') })
const businessRoute = createRoute({ getParentRoute: () => appRoute, path: '/mas/negocio', component: lazyRouteComponent(() => import('./app/SettingsPages'), 'BusinessPage') })
const installRoute = createRoute({ getParentRoute: () => appRoute, path: '/mas/instalar', component: lazyRouteComponent(() => import('./app/SettingsPages'), 'InstallPage') })
const accountRoute = createRoute({ getParentRoute: () => appRoute, path: '/mas/cuenta', component: lazyRouteComponent(() => import('./app/SettingsPages'), 'AccountPage') })

const routeTree = rootRoute.addChildren([homeRoute, payRoute, appointmentRoute, appRoute.addChildren([todayRoute, agendaRoute, clientsRoute, clientRoute, moneyRoute, moreRoute, servicesRoute, galleryRoute, visitsRoute, storageRoute, paymentsRoute, notificationsRoute, suppliesRoute, waitlistRoute, hoursRoute, bookingRoute, depositsRoute, messagesRoute, loyaltyRoute, businessRoute, installRoute, accountRoute])])

export const router = createRouter({ routeTree, scrollRestoration: true })

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

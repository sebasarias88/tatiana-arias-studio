import { createRootRoute, createRoute, createRouter, Link, Outlet } from '@tanstack/react-router'
import { AccountPage, BookingPage, BusinessPage, DepositsPage, HoursPage, InstallPage, LoyaltyPage, MessagesPage } from './app/SettingsPages'
import { Agenda } from './app/Agenda'
import { AppShell } from './app/AppShell'
import { ClientDetail } from './app/ClientDetail'
import { Clients } from './app/Clients'
import { Money } from './app/Money'
import { More } from './app/More'
import { ServicesPage } from './app/ServicesPage'
import { Today } from './app/Today'
import { AppointmentPage } from './public/AppointmentPage'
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
const appointmentRoute = createRoute({ getParentRoute: () => rootRoute, path: '/cita/$token', component: AppointmentPage })

const appRoute = createRoute({ getParentRoute: () => rootRoute, path: '/app', component: AppShell })
const todayRoute = createRoute({ getParentRoute: () => appRoute, path: '/', component: Today })
const agendaRoute = createRoute({ getParentRoute: () => appRoute, path: '/agenda', component: Agenda })
const clientsRoute = createRoute({ getParentRoute: () => appRoute, path: '/clientas', component: Clients })
const clientRoute = createRoute({ getParentRoute: () => appRoute, path: '/clientas/$id', component: ClientDetail })
const moneyRoute = createRoute({ getParentRoute: () => appRoute, path: '/plata', component: Money })
const moreRoute = createRoute({ getParentRoute: () => appRoute, path: '/mas', component: More })
const servicesRoute = createRoute({ getParentRoute: () => appRoute, path: '/mas/servicios', component: ServicesPage })
const hoursRoute = createRoute({ getParentRoute: () => appRoute, path: '/mas/horario', component: HoursPage })
const bookingRoute = createRoute({ getParentRoute: () => appRoute, path: '/mas/reservas', component: BookingPage })
const depositsRoute = createRoute({ getParentRoute: () => appRoute, path: '/mas/abonos', component: DepositsPage })
const messagesRoute = createRoute({ getParentRoute: () => appRoute, path: '/mas/mensajes', component: MessagesPage })
const loyaltyRoute = createRoute({ getParentRoute: () => appRoute, path: '/mas/fidelidad', component: LoyaltyPage })
const businessRoute = createRoute({ getParentRoute: () => appRoute, path: '/mas/negocio', component: BusinessPage })
const installRoute = createRoute({ getParentRoute: () => appRoute, path: '/mas/instalar', component: InstallPage })
const accountRoute = createRoute({ getParentRoute: () => appRoute, path: '/mas/cuenta', component: AccountPage })

const routeTree = rootRoute.addChildren([homeRoute, appointmentRoute, appRoute.addChildren([todayRoute, agendaRoute, clientsRoute, clientRoute, moneyRoute, moreRoute, servicesRoute, hoursRoute, bookingRoute, depositsRoute, messagesRoute, loyaltyRoute, businessRoute, installRoute, accountRoute])])

export const router = createRouter({ routeTree, scrollRestoration: true })

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

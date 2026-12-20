import { contactPhone } from './phone'
import { firstName, formatLongDate, formatMoney, formatTime } from './format'
import { paymentText } from './payments'
import type { AppointmentServiceLine, BusinessSettings, DepositSettings, PaymentAccount } from './types'

/** Variables a template can use, with the label shown in the editor. */
export const messageVariables: Record<string, string> = {
  nombre: 'Nombre de la clienta',
  fecha: 'Fecha de la cita',
  hora: 'Hora de la cita',
  servicios: 'Servicios',
  precio: 'Precio total',
  abono: 'Valor del abono',
  datos_pago: 'Tus datos de pago',
  link_cita: 'Link de la cita',
  link_reservas: 'Link para reservar',
  link_resena: 'Link de reseñas de Google',
  direccion: 'Dirección del estudio',
}

export interface MessageContext {
  origin: string
  business: BusinessSettings
  deposits?: DepositSettings
  payments?: PaymentAccount[]
  clientName: string
  appointment?: {
    startsAt: string
    services: AppointmentServiceLine[]
    expectedTotal: number | null
    complimentary?: boolean
    depositAmount: number | null
    publicToken: string
  }
  /** For messages about a day without an appointment (waitlist). */
  day?: string
}

export interface RenderedMessage {
  text: string
  /** Variables the template uses but that have no value yet (the button warns instead of sending filler). */
  missing: string[]
}

export function renderMessage(template: string, ctx: MessageContext): RenderedMessage {
  const a = ctx.appointment
  const values: Record<string, string | null> = {
    nombre: firstName(ctx.clientName),
    fecha: a ? formatLongDate(a.startsAt) : ctx.day ? formatLongDate(`${ctx.day}T17:00:00.000Z`) : null,
    hora: a ? formatTime(a.startsAt) : null,
    servicios: a ? a.services.map(s => s.name).join(' + ') : null,
    precio: a && a.complimentary ? 'de obsequio 🎁' : a && a.expectedTotal != null ? formatMoney(a.expectedTotal) : null,
    abono: a && a.depositAmount != null ? formatMoney(a.depositAmount) : null,
    datos_pago: paymentText(ctx.payments ?? [], ctx.deposits?.paymentInstructions, ctx.origin),
    link_cita: a ? `${ctx.origin}/cita/${a.publicToken}?src=whatsapp` : null,
    link_reservas: `${ctx.origin}/?src=whatsapp`,
    link_resena: ctx.business.googleReviewUrl?.trim() || null,
    direccion: ctx.business.address?.trim() || null,
  }
  const missing: string[] = []
  const text = template.replace(/\{(\w+)\}/g, (whole, key: string) => {
    if (!(key in values)) return whole
    const v = values[key]
    if (v == null) {
      missing.push(messageVariables[key] ?? key)
      return whole
    }
    return v
  })
  return { text, missing: [...new Set(missing)] }
}

export const whatsappUrl = (phone: string, text?: string) => `https://wa.me/${contactPhone(phone)}${text ? `?text=${encodeURIComponent(text)}` : ''}`

import type { MessageKey, MessageTemplates, Settings } from './types'

export const defaultMessages: MessageTemplates = {
  confirm: 'Hola {nombre} 💅🏻✨ Tu cita quedó confirmada para el {fecha} a las {hora}.\nServicio: {servicios}.\n\nAquí puedes ver tu cita: {link_cita}\n¡Te espero! — Tatiana',
  reminderDayBefore: 'Hola {nombre} 💖 Te recuerdo tu cita de mañana {fecha} a las {hora} ({servicios}).\nSi tienes algún cambio, avísame por aquí. ¡Te espero!',
  reminderSameDay: 'Hola {nombre} ✨ Hoy te espero a las {hora} para tu {servicios}. ¡Nos vemos!',
  depositRequest: 'Hola {nombre} 💅🏻 Para separar tu cita del {fecha} a las {hora} te pido un abono de {abono}.\n\n{datos_pago}\n\nMe envías el comprobante por aquí y te confirmo. ¡Gracias!',
  depositReceived: 'Hola {nombre} ✨ Recibí tu abono de {abono}. Tu cita del {fecha} a las {hora} queda confirmada. ¡Gracias!',
  rescheduled: 'Hola {nombre} 💖 Tu cita quedó para el {fecha} a las {hora} ({servicios}).\nPuedes verla aquí: {link_cita}',
  cancelled: 'Hola {nombre}, tu cita del {fecha} a las {hora} quedó cancelada. Cuando quieras agendamos de nuevo 💅🏻',
  retouch: 'Hola {nombre} 💅🏻✨ Ya te toca el retoque de tus uñitas. ¿Te separo un espacio esta semana? También puedes reservar aquí: {link_reservas}',
  birthday: '¡Feliz cumpleaños, {nombre}! 🎂💖 Que tengas un día hermoso. Te mando un abrazo grande — Tatiana',
  missYou: 'Hola {nombre} 💖 ¡Hace rato no te veo! Cuando quieras consentir tus uñitas, aquí estoy. Reserva aquí: {link_reservas}',
  review: 'Hola {nombre} ✨ Gracias por venir. Si te gustó el resultado, me ayudarías mucho dejando tu opinión aquí: {link_resena} 💖',
  waitlist: 'Hola {nombre} 💅🏻 Se liberó un espacio el {fecha}. ¿Lo quieres? Reserva aquí: {link_reservas}',
  paymentRequest: 'Hola {nombre} 💅🏻 El valor de tu servicio es {precio}. Puedes pagarme por:\n\n{datos_pago}\n\n¡Gracias por venir! ✨',
}

export const messageLabels: Record<MessageKey, string> = {
  confirm: 'Confirmación de cita',
  reminderDayBefore: 'Recordatorio (día antes)',
  reminderSameDay: 'Recordatorio (mismo día)',
  depositRequest: 'Pedir abono',
  depositReceived: 'Abono recibido',
  rescheduled: 'Cita reprogramada',
  cancelled: 'Cita cancelada',
  retouch: 'Te toca retoque',
  birthday: 'Feliz cumpleaños',
  missYou: 'Te extrañamos',
  review: 'Pedir reseña',
  waitlist: 'Se liberó un espacio',
  paymentRequest: 'Datos para pagar',
}

export const defaultSettings: Settings = {
  notifications: { newBooking: true, cancelled: true, waitlist: true, morningSummary: true, pendingReminder: true, eveningReminder: true },
  payments: { accounts: [] },
  business: {
    name: 'Tatiana Arias Estudio',
    tagline: 'Manos y pies con amor y detalle',
    whatsapp: '573212101352',
    instagram: 'nails_tatiana.arias',
    city: 'Armenia, Quindío',
    address: null,
    directions: null,
    mapsUrl: null,
    coords: '4.5440001,-75.6914083',
    googleReviewUrl: null,
  },
  booking: { slotStepMin: 30, bufferMin: 15, minNoticeHours: 3, maxDaysAhead: 45, clientCancelHours: 24, maxPendingPerPhone: 2, remindUnconfirmedHours: 2, workOnHolidays: false },
  deposits: { enabled: false, mode: 'fixed', value: 20000, roundTo: 1000, seasons: [], autoAlwaysAfterNoShows: null, paymentInstructions: null },
  loyalty: { enabled: false, everyN: 10, rewardType: 'percent', rewardValue: 20 },
  goals: { monthlyIncome: null },
  policies: { text: '' },
  messages: defaultMessages,
}

export const settingKeys = Object.keys(defaultSettings) as (keyof Settings)[]

import { MessageCircle } from 'lucide-react'
import { renderMessage, whatsappUrl, type MessageContext } from '@shared/messages'
import type { AppointmentSummary, MessageKey } from '@shared/types'
import { Button, cx } from '@/components/ui'
import { useToast } from '@/components/toast'
import { api } from './api'
import { useBootstrap } from './queries'
import { useQueryClient } from '@tanstack/react-query'

/**
 * Green button that opens WhatsApp with the message already written. Tatiana only taps "send".
 * Nothing is sent automatically, so her number is never at risk.
 */
export function WhatsAppButton({
  template,
  phone,
  clientName,
  clientId,
  appointment,
  day,
  label,
  size = 'md',
  variant = 'whatsapp',
  block,
  sent,
  onSent,
}: {
  template: MessageKey
  phone: string
  clientName: string
  clientId?: string
  appointment?: AppointmentSummary
  day?: string
  label: string
  size?: 'sm' | 'md'
  variant?: 'whatsapp' | 'secondary'
  block?: boolean
  sent?: boolean
  /** Called after WhatsApp opens (e.g. mark a waitlist entry as notified). */
  onSent?: () => void
}) {
  const { data } = useBootstrap()
  const toast = useToast()
  const qc = useQueryClient()
  if (!data) return null
  const ctx: MessageContext = { origin: location.origin, business: data.settings.business, deposits: data.settings.deposits, payments: data.settings.payments.accounts, clientName, appointment, day }
  const { text, missing } = renderMessage(data.settings.messages[template], ctx)
  return (
    <Button
      size={size}
      variant={variant}
      block={block}
      className={cx(sent && variant === 'whatsapp' && 'bg-whatsapp/80')}
      icon={<MessageCircle className="size-4" />}
      onClick={() => {
        if (missing.length) {
          toast(`Falta: ${missing.join(', ')}. Complétalo en Más → Mi negocio o Abonos.`, 'error')
          return
        }
        window.open(whatsappUrl(phone, text), '_blank', 'noopener')
        onSent?.()
        // Remember it was sent (marks reminders as done). Failure here is harmless.
        api('admin/messages', { body: { template, clientId: clientId ?? appointment?.clientId ?? null, appointmentId: appointment?.id ?? null } })
          .then(() => Promise.all([qc.invalidateQueries({ queryKey: ['today'] }), qc.invalidateQueries({ queryKey: ['appointment'] }), qc.invalidateQueries({ queryKey: ['calendar'] })]))
          .catch(() => {})
      }}
    >
      {sent ? `${label} ✓` : label}
    </Button>
  )
}

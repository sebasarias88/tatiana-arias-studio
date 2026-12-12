import type { PaymentAccount, PaymentAccountType } from './types'

export const accountTypeLabel: Record<PaymentAccountType, string> = {
  nequi: 'Nequi',
  daviplata: 'Daviplata',
  bancolombia: 'Bancolombia',
  llave: 'Llave Bre-B',
  bank: 'Cuenta bancaria',
  other: 'Otro',
}

export const accountTitle = (a: PaymentAccount) => (a.type === 'bank' || a.type === 'other' ? a.label || accountTypeLabel[a.type] : accountTypeLabel[a.type])

/**
 * Text for {datos_pago}: one line per account, the link to the QR page when there is a QR,
 * and her extra note (from Abonos) at the end.
 */
export function paymentText(accounts: PaymentAccount[], extra: string | null | undefined, origin: string): string | null {
  const lines = accounts.map(a => `• ${accountTitle(a)}: ${a.number}${a.holder ? ` (${a.holder})` : ''}`)
  if (accounts.some(a => a.qrKey)) lines.push(`• Código QR: ${origin}/pagar`)
  const note = extra?.trim()
  if (!lines.length) return note || null
  return note ? `${lines.join('\n')}\n\n${note}` : lines.join('\n')
}

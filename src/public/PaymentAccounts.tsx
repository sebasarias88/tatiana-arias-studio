import { Check, Copy } from 'lucide-react'
import { useState } from 'react'
import { photoUrl } from '@shared/media'
import { accountTitle } from '@shared/payments'
import type { PaymentAccount } from '@shared/types'

/** Her payment accounts for clients: copy the number with one tap, QR codes big enough to scan. */
export function PaymentAccounts({ accounts, showQr = true }: { accounts: PaymentAccount[]; showQr?: boolean }) {
  const [copied, setCopied] = useState<string | null>(null)
  if (!accounts.length) return null
  return (
    <ul className="flex flex-col gap-2">
      {accounts.map(a => (
        <li key={a.id} className="rounded-2xl bg-surface p-3 ring-1 ring-nude/70">
          <div className="flex items-center gap-3">
            <span className="min-w-0 flex-1 text-left">
              <span className="block text-sm text-muted">{accountTitle(a)}</span>
              <span className="block font-semibold tabular-nums break-all">{a.number}</span>
              {a.holder && <span className="block text-sm text-muted">{a.holder}</span>}
            </span>
            <button
              type="button"
              aria-label={`Copiar ${accountTitle(a)}`}
              onClick={() =>
                navigator.clipboard
                  .writeText(a.number)
                  .then(() => {
                    setCopied(a.id)
                    setTimeout(() => setCopied(null), 1800)
                  })
                  .catch(() => {})
              }
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-blush px-3.5 text-sm font-semibold text-wine"
            >
              {copied === a.id ? <Check className="size-4" /> : <Copy className="size-4" />}
              {copied === a.id ? 'Copiado' : 'Copiar'}
            </button>
          </div>
          {showQr && a.qrKey && <img src={photoUrl(a.qrKey, 'full')} alt={`Código QR de ${accountTitle(a)}`} loading="lazy" className="mx-auto mt-3 w-full max-w-64 rounded-xl bg-white object-contain" />}
        </li>
      ))}
    </ul>
  )
}

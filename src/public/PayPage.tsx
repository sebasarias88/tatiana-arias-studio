import { useQuery } from '@tanstack/react-query'
import { DesktopFrame } from './DesktopFrame'
import { Link } from '@tanstack/react-router'
import { useEffect } from 'react'
import type { PublicCatalog } from '@shared/types'
import { api } from '@/lib/api'
import { EmptyState, ErrorBox, Skeleton } from '@/components/ui'
import { PaymentAccounts } from './PaymentAccounts'
import { track } from './track'

/** /pagar — the link Tatiana sends in payment messages: accounts and QR codes. */
export function PayPage() {
  const q = useQuery({ queryKey: ['public-catalog'], queryFn: () => api<PublicCatalog>('public/catalog'), staleTime: 60_000 })
  useEffect(() => {
    track('page_view')
    document.title = 'Pagar · Tatiana Arias Estudio'
    const m = document.createElement('meta')
    m.name = 'robots'
    m.content = 'noindex'
    document.head.appendChild(m)
    return () => m.remove()
  }, [])
  return (
    <DesktopFrame>
      <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-6 pt-[max(2.5rem,env(safe-area-inset-top))] pb-12 lg:min-h-0 lg:w-full lg:px-0 lg:py-0">
        <Link to="/" className="font-display text-2xl font-semibold">
          Tatiana Arias <span className="text-wine italic">Estudio</span>
        </Link>
        <div>
          <h1 className="font-display text-4xl font-semibold">Datos para pagar</h1>
          <p className="mt-1 text-muted">Copia el número o escanea el código QR desde tu app.</p>
        </div>
        {q.isPending ? (
          <Skeleton className="h-64" />
        ) : q.isError ? (
          <ErrorBox message="No pudimos cargar los datos de pago." onRetry={() => q.refetch()} />
        ) : q.data.payments.length ? (
          <>
            <PaymentAccounts accounts={q.data.payments} />
            {q.data.deposits.paymentInstructions && <p className="rounded-2xl bg-blush px-4 py-3 text-sm whitespace-pre-line">{q.data.deposits.paymentInstructions}</p>}
          </>
        ) : (
          <EmptyState title="Pronto">Escríbele a Tatiana por WhatsApp para recibir los datos de pago.</EmptyState>
        )}
      </main>
    </DesktopFrame>
  )
}

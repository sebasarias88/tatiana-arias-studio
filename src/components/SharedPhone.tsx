import { Users } from 'lucide-react'
import { useState } from 'react'
import { ApiError } from '@/lib/api'
import { Button } from '@/components/ui'

/**
 * Handles "that WhatsApp already belongs to another client" (HTTP 409). Instead of a dead end,
 * Tatiana can confirm they share the number (e.g. a mother and her daughter) and save anyway.
 */
export function useSharedPhone() {
  const [conflict, setConflict] = useState<string | null>(null)
  return {
    conflict,
    reset: () => setConflict(null),
    /** For useAction's onError: true when it was a shared-number conflict (no error toast). */
    handle: (e: unknown) => {
      if (e instanceof ApiError && e.status === 409) {
        setConflict(e.message)
        return true
      }
      return false
    },
  }
}

export function SharedPhoneNotice({ message, loading, onConfirm }: { message: string; loading: boolean; onConfirm: () => void }) {
  return (
    <div role="alert" className="flex flex-col gap-3 rounded-2xl bg-blush p-4 text-sm">
      <div className="flex gap-3">
        <Users className="mt-0.5 size-5 shrink-0 text-wine" aria-hidden />
        <div>
          <p className="font-semibold">{message}.</p>
          <p className="mt-1 text-muted">Si son familia (por ejemplo mamá e hija) pueden usar el mismo número: cada una queda como clienta aparte, con sus citas y su historial.</p>
        </div>
      </div>
      <Button variant="secondary" loading={loading} onClick={onConfirm}>
        Sí, comparten el número
      </Button>
    </div>
  )
}

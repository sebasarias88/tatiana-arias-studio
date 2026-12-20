import { useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query'
import type { AppointmentSummary, Bootstrap, ClientDetail, ClientListItem, MoneySummary, Owner, Settings, TimeOff, TodayData } from '@shared/types'
import { api } from './api'
import { useToast } from '@/components/toast'
import { errorMessage } from './api'

export const keys = {
  auth: ['auth'] as const,
  bootstrap: ['bootstrap'] as const,
  today: ['today'] as const,
  calendar: (from: string, to: string) => ['calendar', from, to] as const,
  appointment: (id: string) => ['appointment', id] as const,
  clients: (q: string) => ['clients', q] as const,
  client: (id: string) => ['client', id] as const,
  money: (from: string, to: string) => ['money', from, to] as const,
}

export const useAuth = () => useQuery({ queryKey: keys.auth, queryFn: () => api<{ owner: Owner | null; setupNeeded: boolean }>('auth/status'), staleTime: Infinity })

export const useBootstrap = () => useQuery({ queryKey: keys.bootstrap, queryFn: () => api<Bootstrap>('admin/bootstrap') })

export const useToday = () => useQuery({ queryKey: keys.today, queryFn: () => api<TodayData>('admin/today'), refetchInterval: 60_000 })

export const useCalendar = (from: string, to: string) =>
  useQuery({ queryKey: keys.calendar(from, to), queryFn: () => api<{ appointments: AppointmentSummary[]; timeOff: TimeOff[] }>(`admin/calendar?from=${from}&to=${to}`), refetchInterval: 60_000 })

export const useClients = (q: string) => useQuery({ queryKey: keys.clients(q), queryFn: () => api<ClientListItem[]>(`admin/clients?q=${encodeURIComponent(q)}`), placeholderData: prev => prev })

export const useClient = (id: string) => useQuery({ queryKey: keys.client(id), queryFn: () => api<ClientDetail>(`admin/clients/${id}`) })

export const useMoney = (from: string, to: string) => useQuery({ queryKey: keys.money(from, to), queryFn: () => api<MoneySummary>(`admin/money?from=${from}&to=${to}`), placeholderData: prev => prev })

/**
 * Mutation that refreshes everything that may show the changed data before it resolves,
 * so the spinner stays until the screen already shows the new value.
 */
export function useAction<TVars, TResult = unknown>(fn: (v: TVars) => Promise<TResult>, opts: { success?: string | ((r: TResult) => string); invalidate?: QueryKey[]; onSuccess?: (r: TResult, v: TVars) => void; onError?: (e: unknown) => boolean } = {}) {
  const qc = useQueryClient()
  const toast = useToast()
  return useMutation({
    mutationFn: fn,
    onSuccess: async (r, v) => {
      const list = opts.invalidate ?? [['today'], ['calendar'], ['appointment'], ['clients'], ['client'], ['money']]
      await Promise.all(list.map(k => qc.invalidateQueries({ queryKey: k })))
      if (opts.success) toast(typeof opts.success === 'function' ? opts.success(r) : opts.success)
      opts.onSuccess?.(r, v)
    },
    onError: e => {
      if (!opts.onError?.(e)) toast(errorMessage(e), 'error')
    },
  })
}

export function useSaveSetting<K extends keyof Settings>(key: K) {
  return useAction((value: Partial<Settings[K]>) => api<Settings[K]>(`admin/settings/${key}`, { method: 'PUT', body: value }), { success: 'Guardado', invalidate: [keys.bootstrap] })
}

import { useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { Check, Merge, Trash2, Users } from 'lucide-react'
import { useMemo, useState } from 'react'
import { formatShortDate } from '@shared/format'
import { contactPhone, formatPhone } from '@shared/phone'
import type { ClientDetail, ClientListItem } from '@shared/types'
import { api } from '@/lib/api'
import { useAction, useClients } from '@/lib/queries'
import { Button, Card, cx, Picker, Sheet } from '@/components/ui'

/*
 * Cleaning up the client list: delete a client, merge two records of the same person,
 * and review the possible duplicates the server finds (same name, or same first + last name).
 */

const DISMISSED_KEY = 'tae:dismissed-duplicates'
const groupKey = (g: ClientListItem[]) => g.map(c => c.id).sort().join('|')

function readDismissed(): string[] {
  try {
    return JSON.parse(localStorage.getItem(DISMISSED_KEY) ?? '[]') as string[]
  } catch {
    return []
  }
}

function writeDismissed(list: string[]) {
  try {
    localStorage.setItem(DISMISSED_KEY, JSON.stringify(list.slice(-200)))
  } catch {
    /* storage unavailable: the group just shows up again */
  }
}

const clientLine = (c: ClientListItem) =>
  `${formatPhone(c.phone)} · ${c.visits} ${c.visits === 1 ? 'visita' : 'visitas'}${c.lastVisit ? ` · última ${formatShortDate(c.lastVisit)}` : ''}`

// ---------------------------------------------------------------- duplicates (Clientas list)

export function DuplicatesCard() {
  const { data } = useQuery({ queryKey: ['clients', 'duplicates'], queryFn: () => api<ClientListItem[][]>('admin/clients/duplicates'), staleTime: 60_000 })
  const [dismissed, setDismissed] = useState(readDismissed)
  const [open, setOpen] = useState(false)
  const groups = useMemo(() => (data ?? []).filter(g => !dismissed.includes(groupKey(g))), [data, dismissed])
  if (!groups.length) return null

  const dismiss = (g: ClientListItem[]) => {
    const next = [...dismissed, groupKey(g)]
    setDismissed(next)
    writeDismissed(next)
  }

  return (
    <>
      <Card className="flex items-center gap-3 !py-3">
        <Users className="size-5 shrink-0 text-wine" />
        <p className="flex-1 text-sm">
          <span className="font-semibold">{groups.length === 1 ? 'Una clienta podría estar repetida' : `${groups.length} clientas podrían estar repetidas`}</span>
        </p>
        <Button size="sm" variant="soft" onClick={() => setOpen(true)}>
          Revisar
        </Button>
      </Card>
      <Sheet open={open} onClose={() => setOpen(false)} title="Posibles repetidas">
        <div className="flex flex-col gap-4">
          <p className="text-sm text-muted">Escoge con cuál te quedas: las citas, fotos y pagos de las demás pasan a esa, y las repetidas se borran.</p>
          {groups.map(g => (
            <DuplicateGroup key={groupKey(g)} group={g} onDismiss={() => dismiss(g)} onDone={() => groups.length === 1 && setOpen(false)} />
          ))}
        </div>
      </Sheet>
    </>
  )
}

function DuplicateGroup({ group, onDismiss, onDone }: { group: ClientListItem[]; onDismiss: () => void; onDone: () => void }) {
  const [keep, setKeep] = useState(group[0].id)
  const kept = group.find(c => c.id === keep) ?? group[0]
  const others = group.filter(c => c.id !== kept.id)
  const merge = useAction(
    async () => {
      for (const o of others) await api(`admin/clients/${kept.id}/merge`, { body: { sourceId: o.id } })
    },
    { success: `Listo, quedó una sola ${kept.name}`, onSuccess: onDone },
  )
  return (
    <section className="flex flex-col gap-2 rounded-card bg-surface p-3 ring-1 ring-nude/60">
      <div role="radiogroup" aria-label="Con cuál te quedas" className="flex flex-col gap-2">
        {group.map(c => (
          <button
            key={c.id}
            type="button"
            role="radio"
            aria-checked={c.id === kept.id}
            disabled={merge.isPending}
            onClick={() => setKeep(c.id)}
            className={cx('flex items-center gap-3 rounded-2xl px-3 py-2.5 text-left ring-1 transition-colors', c.id === kept.id ? 'bg-blush ring-wine' : 'ring-nude hover:bg-blush/40')}
          >
            <span className={cx('grid size-6 shrink-0 place-items-center rounded-full ring-1', c.id === kept.id ? 'bg-wine text-white ring-wine' : 'ring-nude')}>
              {c.id === kept.id && <Check className="size-4" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{c.name}</span>
              <span className="block truncate text-sm text-muted">{clientLine(c)}</span>
            </span>
            {c.id === kept.id && <span className="shrink-0 text-xs font-semibold text-wine">Se queda</span>}
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <Button className="flex-1" icon={<Merge className="size-4" />} loading={merge.isPending} onClick={() => merge.mutate(undefined)}>
          Unir en una
        </Button>
        <Button variant="ghost" disabled={merge.isPending} onClick={onDismiss}>
          No son la misma
        </Button>
      </div>
    </section>
  )
}

// ---------------------------------------------------------------- client detail options

export function ClientOptions({ client }: { client: ClientDetail }) {
  const [merging, setMerging] = useState(false)
  const [deleting, setDeleting] = useState(false)
  return (
    <section className="flex flex-col gap-2 lg:flex-row lg:justify-end lg:border-t lg:border-nude/60 lg:pt-5">
      <Button variant="secondary" block className="lg:w-auto" icon={<Merge className="size-4" />} onClick={() => setMerging(true)}>
        Unir con otra clienta
      </Button>
      <Button variant="danger" block className="lg:w-auto" icon={<Trash2 className="size-4" />} onClick={() => setDeleting(true)}>
        Borrar clienta
      </Button>
      <MergeSheet open={merging} client={client} onClose={() => setMerging(false)} />
      <DeleteSheet open={deleting} client={client} onClose={() => setDeleting(false)} />
    </section>
  )
}

function MergeSheet({ open, client, onClose }: { open: boolean; client: ClientDetail; onClose: () => void }) {
  const list = useClients('')
  const [sourceId, setSourceId] = useState<string | null>(null)
  const source = list.data?.find(c => c.id === sourceId)
  const options = useMemo(() => (list.data ?? []).filter(c => c.id !== client.id).map(c => ({ value: c.id, label: c.name, hint: clientLine(c) })), [list.data, client.id])
  const merge = useAction(() => api(`admin/clients/${client.id}/merge`, { body: { sourceId } }), {
    success: 'Clientas unidas',
    onSuccess: () => {
      setSourceId(null)
      onClose()
    },
  })
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Unir con otra clienta"
      footer={
        <Button block size="lg" icon={<Merge className="size-5" />} disabled={!source} loading={merge.isPending} onClick={() => merge.mutate(undefined)}>
          Unir
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-muted">Úsalo cuando la misma persona quedó guardada dos veces, por ejemplo con otro número.</p>
        <Picker label="Clienta repetida" value={sourceId} onChange={setSourceId} options={options} loading={list.isPending} placeholder="Buscar clienta…" />
        {source && (
          <Card className="text-sm">
            Las citas, fotos y pagos de <strong>{source.name}</strong> pasan a <strong>{client.name}</strong>, y {source.name} se borra.
            {contactPhone(source.phone) !== contactPhone(client.phone) && (
              <>
                {' '}
                Su número {formatPhone(source.phone)} queda anotado en las notas.
              </>
            )}
          </Card>
        )}
      </div>
    </Sheet>
  )
}

function DeleteSheet({ open, client, onClose }: { open: boolean; client: ClientDetail; onClose: () => void }) {
  const navigate = useNavigate()
  const appointments = client.appointments.length
  const upcoming = client.appointments.filter(a => ['pending', 'confirmed', 'arrived'].includes(a.status) && new Date(a.endsAt).getTime() > Date.now()).length
  const remove = useAction(() => api(`admin/clients/${client.id}`, { method: 'DELETE' }), {
    success: `${client.name} se borró`,
    invalidate: [['clients'], ['today'], ['calendar'], ['money']],
    onSuccess: () => navigate({ to: '/app/clientas' }),
  })
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`¿Borrar a ${client.name}?`}
      footer={
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" disabled={remove.isPending} onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="danger" className="flex-1" icon={<Trash2 className="size-4" />} disabled={upcoming > 0} loading={remove.isPending} onClick={() => remove.mutate(undefined)}>
            Sí, borrar
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3 text-sm">
        {upcoming > 0 && (
          <Card className="!bg-blush text-wine">
            Tiene {upcoming === 1 ? 'una cita próxima' : `${upcoming} citas próximas`}. {upcoming === 1 ? 'Cancélala' : 'Cancélalas'} primero para poder borrarla.
          </Card>
        )}
        <p>Esto no se puede deshacer.</p>
        <ul className="list-disc pl-5 text-muted">
          <li>{appointments === 0 ? 'No tiene citas.' : appointments === 1 ? 'Se borra su cita del historial.' : `Se borran sus ${appointments} citas del historial.`}</li>
          {client.photos.length > 0 && <li>{client.photos.length === 1 ? 'Se borra su foto.' : `Se borran sus ${client.photos.length} fotos.`}</li>}
          <li>Lo que te pagó sigue contando en Dinero.</li>
        </ul>
        <p className="text-muted">Si es la misma persona guardada dos veces, mejor usa “Unir con otra clienta”.</p>
      </div>
    </Sheet>
  )
}

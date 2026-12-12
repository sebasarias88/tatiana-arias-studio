import { useQuery } from '@tanstack/react-query'
import { Minus, PackagePlus, Plus, ShoppingBag, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { formatMoney, formatShortDate } from '@shared/format'
import type { Supply, SupplyMovement } from '@shared/types'
import { api } from '@/lib/api'
import { useAction } from '@/lib/queries'
import { useToast } from '@/components/toast'
import { Button, Card, cx, EmptyState, ErrorBox, Field, MoneyInput, Picker, SectionTitle, Segmented, Sheet, Skeleton, SkeletonList, TextArea, TextInput } from '@/components/ui'
import { SubPage } from './More'

/*
 * Supplies inventory. Made for one hand on the phone: "Usé 1" and "Compré" right on each row.
 * A purchase with a price is also saved as an expense (shows in Dinero).
 */

const units = [
  { value: 'unidad', one: 'unidad', many: 'unidades' },
  { value: 'frasco', one: 'frasco', many: 'frascos' },
  { value: 'caja', one: 'caja', many: 'cajas' },
  { value: 'paquete', one: 'paquete', many: 'paquetes' },
  { value: 'rollo', one: 'rollo', many: 'rollos' },
  { value: 'par', one: 'par', many: 'pares' },
  { value: 'ml', one: 'ml', many: 'ml' },
  { value: 'g', one: 'g', many: 'g' },
] as const
type Unit = (typeof units)[number]['value']

const num = (n: number) => n.toLocaleString('es-CO', { maximumFractionDigits: 2 })
const leftText = (n: number, unit: string) => `${n === 1 ? 'Queda' : 'Quedan'} ${amountText(n, unit)}`
export const amountText = (n: number, unit: string) => {
  const u = units.find(x => x.value === unit)
  return `${num(n)} ${u ? (n === 1 ? u.one : u.many) : unit}`
}
const parseQty = (s: string) => {
  const n = Number(s.replace(',', '.'))
  return s.trim() && Number.isFinite(n) ? n : null
}

const useSupplies = () => useQuery({ queryKey: ['supplies'], queryFn: () => api<Supply[]>('admin/supplies') })
const supplyKeys = [['supplies'], ['supply-movements'], ['today'], ['money']]

export function SuppliesPage() {
  const { data, isPending, isError, refetch } = useSupplies()
  const toast = useToast()
  const [filter, setFilter] = useState<'all' | 'low'>('all')
  const [editing, setEditing] = useState<Supply | 'new' | null>(null)
  const [buying, setBuying] = useState<Supply | null>(null)
  const [usingId, setUsingId] = useState<string | null>(null)
  const low = useMemo(() => (data ?? []).filter(s => s.low), [data])
  const list = filter === 'low' ? low : (data ?? [])

  const use = useAction((s: Supply) => api<Supply>(`admin/supplies/${s.id}/use`, { body: { qty: 1 } }), {
    invalidate: supplyKeys,
    success: r => (r.low ? `${leftText(r.stock, r.unit)}: ya toca comprar` : leftText(r.stock, r.unit)),
  })

  async function shareList() {
    const text = `Lista de compras 🛍️\n${low.map(s => `• ${s.name} (${leftText(s.stock, s.unit).toLowerCase()})`).join('\n')}`
    try {
      if (navigator.share) await navigator.share({ text })
      else {
        await navigator.clipboard.writeText(text)
        toast('Lista copiada')
      }
    } catch {
      /* cancelled */
    }
  }

  return (
    <SubPage wide title="Insumos" intro="Lo que tienes para trabajar y cuánto te queda. Te aviso cuando algo se esté acabando.">
      <div className="flex gap-2">
        <Button className="flex-1 lg:flex-none" icon={<PackagePlus className="size-4" />} onClick={() => setEditing('new')}>
          Nuevo insumo
        </Button>
        {low.length > 0 && (
          <Button variant="soft" icon={<ShoppingBag className="size-4" />} onClick={shareList}>
            Lista de compras
          </Button>
        )}
      </div>

      {isPending ? (
        <SkeletonList rows={5} />
      ) : isError ? (
        <ErrorBox message="No se pudieron cargar los insumos." onRetry={() => refetch()} />
      ) : !data.length ? (
        <EmptyState title="Aún no tienes insumos">Agrega lo que más usas: esmaltes, bases, limas, algodón… y cuántos tienes.</EmptyState>
      ) : (
        <>
          {low.length > 0 && (
            <div className="lg:max-w-md">
              <Segmented
                label="Mostrar"
                value={filter}
                onChange={setFilter}
                options={[
                  { value: 'all', label: `Todos (${data.length})` },
                  { value: 'low', label: `Por acabarse (${low.length})` },
                ]}
              />
            </div>
          )}
          <ul className="flex flex-col gap-2 lg:grid lg:grid-cols-2 lg:gap-3">
            {list.map(s => (
              <li key={s.id}>
                <Card className={cx('flex items-center gap-3 !p-3', s.low && '!ring-danger/40')}>
                  <button type="button" onClick={() => setEditing(s)} className="min-w-0 flex-1 text-left" aria-label={`Editar ${s.name}`}>
                    <span className="block truncate font-semibold">{s.name}</span>
                    <span className={cx('block text-sm', s.low ? 'font-semibold text-danger' : 'text-muted')}>
                      {s.stock === 0 ? 'Se acabó' : leftText(s.stock, s.unit)}
                      {s.low && s.stock > 0 && ' · por acabarse'}
                    </span>
                  </button>
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={<Minus className="size-4" />}
                    aria-label={`Usé 1 de ${s.name}`}
                    disabled={s.stock <= 0 || (use.isPending && usingId !== s.id)}
                    loading={use.isPending && usingId === s.id}
                    onClick={() => {
                      setUsingId(s.id)
                      use.mutate(s)
                    }}
                  >
                    Usé 1
                  </Button>
                  <Button size="sm" variant="soft" icon={<Plus className="size-4" />} aria-label={`Compré ${s.name}`} onClick={() => setBuying(s)}>
                    Compré
                  </Button>
                </Card>
              </li>
            ))}
          </ul>
        </>
      )}

      {editing && <SupplySheet supply={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {buying && <PurchaseSheet supply={buying} onClose={() => setBuying(null)} />}
    </SubPage>
  )
}

function PurchaseSheet({ supply, onClose }: { supply: Supply; onClose: () => void }) {
  const [qty, setQty] = useState('1')
  const [total, setTotal] = useState<number | null>(supply.unitCost)
  const n = parseQty(qty)
  const buy = useAction(() => api<Supply>(`admin/supplies/${supply.id}/purchase`, { body: { qty: n, total } }), {
    invalidate: supplyKeys,
    success: r => `Ahora tienes ${amountText(r.stock, r.unit)}`,
    onSuccess: onClose,
  })
  return (
    <Sheet
      open
      onClose={onClose}
      title={`Compré ${supply.name}`}
      footer={
        <Button block size="lg" disabled={!n || n <= 0} loading={buy.isPending} onClick={() => buy.mutate(undefined)}>
          Guardar compra
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label={`¿Cuántos compraste? (${units.find(u => u.value === supply.unit)?.many ?? supply.unit})`} htmlFor="buy-qty">
          <TextInput
            id="buy-qty"
            inputMode="decimal"
            value={qty}
            onChange={e => {
              setQty(e.target.value)
              const q = parseQty(e.target.value)
              if (supply.unitCost && q) setTotal(Math.round(supply.unitCost * q))
            }}
          />
        </Field>
        <Field label="¿Cuánto pagaste en total?" htmlFor="buy-total" hint="Opcional. Si lo escribes, queda como gasto en Dinero.">
          <MoneyInput id="buy-total" value={total} onChange={setTotal} />
        </Field>
      </div>
    </Sheet>
  )
}

function SupplySheet({ supply, onClose }: { supply: Supply | null; onClose: () => void }) {
  const [name, setName] = useState(supply?.name ?? '')
  const [unit, setUnit] = useState<Unit>((supply?.unit as Unit) ?? 'unidad')
  const [stock, setStock] = useState(supply ? String(supply.stock).replace('.', ',') : '')
  const [minStock, setMinStock] = useState(supply ? String(supply.minStock).replace('.', ',') : '1')
  const [unitCost, setUnitCost] = useState<number | null>(supply?.unitCost ?? null)
  const [notes, setNotes] = useState(supply?.notes ?? '')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const body = { name, unit, stock: parseQty(stock) ?? 0, minStock: parseQty(minStock) ?? 0, unitCost, notes }
  const save = useAction(() => (supply ? api(`admin/supplies/${supply.id}`, { method: 'PATCH', body }) : api('admin/supplies', { body })), {
    invalidate: supplyKeys,
    success: supply ? 'Insumo actualizado' : 'Insumo agregado',
    onSuccess: onClose,
  })
  const remove = useAction(() => api(`admin/supplies/${supply!.id}`, { method: 'DELETE' }), { invalidate: supplyKeys, success: 'Insumo quitado', onSuccess: onClose })
  const history = useQuery({ queryKey: ['supply-movements', supply?.id], queryFn: () => api<SupplyMovement[]>(`admin/supplies/${supply!.id}/movements`), enabled: !!supply })

  return (
    <Sheet
      open
      onClose={onClose}
      title={supply ? supply.name : 'Nuevo insumo'}
      footer={
        <Button block size="lg" loading={save.isPending} disabled={remove.isPending} onClick={() => save.mutate(undefined)}>
          Guardar
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Nombre" htmlFor="sup-name">
          <TextInput id="sup-name" value={name} onChange={e => setName(e.target.value)} placeholder="Ej. Base rubber" autoComplete="off" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={supply ? 'Tienes ahora' : 'Tienes'} htmlFor="sup-stock">
            <TextInput id="sup-stock" inputMode="decimal" value={stock} onChange={e => setStock(e.target.value)} placeholder="0" />
          </Field>
          <Field label="Se cuenta por" htmlFor="sup-unit">
            <Picker id="sup-unit" label="Se cuenta por" value={unit} onChange={setUnit} options={units.map(u => ({ value: u.value, label: u.one }))} searchable={false} />
          </Field>
        </div>
        <Field label="Avísame cuando queden" htmlFor="sup-min" hint="Cuando llegue a esta cantidad o menos, te aviso que toca comprar. Pon 0 para no avisar.">
          <TextInput id="sup-min" inputMode="decimal" value={minStock} onChange={e => setMinStock(e.target.value)} />
        </Field>
        <Field label="Precio por unidad" htmlFor="sup-cost" hint="Opcional. Se llena solo cuando registras una compra con precio.">
          <MoneyInput id="sup-cost" value={unitCost} onChange={setUnitCost} />
        </Field>
        <Field label="Notas" htmlFor="sup-notes">
          <TextArea id="sup-notes" value={notes} onChange={e => setNotes(e.target.value)} rows={2} placeholder="Marca, color, dónde lo compras…" />
        </Field>

        {supply && (
          <section>
            <SectionTitle>Movimientos</SectionTitle>
            {history.isPending ? (
              <Skeleton className="h-24" />
            ) : history.data?.length ? (
              <ul className="flex flex-col overflow-hidden rounded-card ring-1 ring-nude/60">
                {history.data.map(m => (
                  <li key={m.id} className="flex justify-between gap-3 border-b border-nude/50 px-3 py-2 text-sm last:border-0">
                    <span>
                      {m.reason === 'purchase' ? 'Compra' : m.reason === 'use' ? 'Usado' : (m.note ?? 'Ajuste')} · {formatShortDate(m.at)}
                    </span>
                    <span className={cx('shrink-0 font-semibold', m.qty < 0 ? 'text-muted' : 'text-sage')}>
                      {m.qty > 0 ? '+' : ''}
                      {num(m.qty)}
                      {m.expenseAmount ? ` · ${formatMoney(m.expenseAmount)}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-1 text-sm text-muted">Todavía no hay movimientos.</p>
            )}
          </section>
        )}

        {supply &&
          (confirmDelete ? (
            <Card className="flex flex-col gap-2 text-sm">
              <p>¿Quitar {supply.name} de tus insumos? Las compras que ya registraste siguen en Dinero.</p>
              <div className="flex gap-2">
                <Button variant="secondary" className="flex-1" disabled={remove.isPending} onClick={() => setConfirmDelete(false)}>
                  No
                </Button>
                <Button variant="danger" className="flex-1" loading={remove.isPending} onClick={() => remove.mutate(undefined)}>
                  Sí, quitar
                </Button>
              </div>
            </Card>
          ) : (
            <Button variant="danger" icon={<Trash2 className="size-4" />} onClick={() => setConfirmDelete(true)}>
              Quitar insumo
            </Button>
          ))}
      </div>
    </Sheet>
  )
}

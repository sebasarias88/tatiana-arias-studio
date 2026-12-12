import { Plus, Trash2, TrendingDown, TrendingUp } from 'lucide-react'
import { useState } from 'react'
import { formatMoney, formatShortDate } from '@shared/format'
import { addDays, monthDays, startOfWeek, todayLocal } from '@shared/time'
import type { ExpenseCategory } from '@shared/types'
import { api } from '@/lib/api'
import { useAction, useBootstrap, useMoney } from '@/lib/queries'
import { Button, Card, cx, ErrorBox, Field, IconButton, MoneyInput, Picker, SectionTitle, Segmented, Sheet, Skeleton, Spinner, TextInput } from '@/components/ui'
import { methodLabel } from './status'

type Period = 'day' | 'week' | 'month' | 'year'

const expenseLabels: Record<ExpenseCategory, string> = {
  supplies: 'Insumos',
  rent: 'Arriendo',
  utilities: 'Servicios públicos',
  transport: 'Transporte',
  training: 'Capacitación',
  equipment: 'Equipos',
  other: 'Otros',
}

function periodRange(p: Period) {
  const today = todayLocal()
  if (p === 'day') return { from: today, to: today }
  if (p === 'week') return { from: startOfWeek(today), to: addDays(startOfWeek(today), 6) }
  if (p === 'month') {
    const d = monthDays(today.slice(0, 7))
    return { from: d[0], to: d[d.length - 1] }
  }
  return { from: `${today.slice(0, 4)}-01-01`, to: `${today.slice(0, 4)}-12-31` }
}

const prevLabel: Record<Period, string> = { day: 'ayer', week: 'la semana pasada', month: 'el mes pasado', year: 'el año pasado' }

export function Money() {
  const [period, setPeriod] = useState<Period>('month')
  const range = periodRange(period)
  const { data, isPending, isError, refetch, isFetching } = useMoney(range.from, range.to)
  const boot = useBootstrap()
  const [adding, setAdding] = useState(false)
  const removeExpense = useAction((id: string) => api(`admin/expenses/${id}`, { method: 'DELETE' }), { success: 'Gasto borrado', invalidate: [['money']] })
  const removePayment = useAction((id: string) => api(`admin/payments/${id}`, { method: 'DELETE' }), { success: 'Pago borrado' })
  const goal = boot.data?.settings.goals.monthlyIncome

  return (
    <div className="flex flex-col gap-5">
      <header className="flex items-center justify-between gap-2">
        <h1 className="font-display text-4xl font-semibold">Dinero</h1>
        <Button size="sm" variant="soft" icon={<Plus className="size-4" />} onClick={() => setAdding(true)}>
          Gasto
        </Button>
      </header>
      <Segmented
        label="Periodo"
        value={period}
        onChange={setPeriod}
        options={[
          { value: 'day', label: 'Hoy' },
          { value: 'week', label: 'Semana' },
          { value: 'month', label: 'Mes' },
          { value: 'year', label: 'Año' },
        ]}
      />

      {isPending ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-36" />
          <Skeleton className="h-48" />
        </div>
      ) : isError ? (
        <ErrorBox message="No se pudo cargar el resumen." onRetry={() => refetch()} />
      ) : (
        <div className={cx('flex flex-col gap-5 transition-opacity', isFetching && 'opacity-60')} aria-busy={isFetching || undefined}>
          <Card className="flex flex-col gap-3 !bg-wine text-white ring-0">
            <p className="text-sm text-white/80">Ganancia real</p>
            <p className="text-4xl font-semibold tabular-nums">{formatMoney(data.profit)}</p>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <p>
                <span className="block text-white/75">Ingresos</span>
                <span className="text-lg font-semibold">{formatMoney(data.income + data.tips)}</span>
              </p>
              <p>
                <span className="block text-white/75">Gastos</span>
                <span className="text-lg font-semibold">{formatMoney(data.expenses)}</span>
              </p>
            </div>
            <Trend now={data.profit} before={data.previous.profit} label={prevLabel[period]} />
          </Card>

          {period === 'month' && goal ? (
            <Card>
              <p className="flex justify-between text-sm">
                <span className="font-semibold">Meta del mes</span>
                <span>
                  {formatMoney(data.income + data.tips)} de {formatMoney(goal)}
                </span>
              </p>
              <div className="mt-2 h-3 overflow-hidden rounded-full bg-blush">
                <div className="h-full rounded-full bg-wine" style={{ width: `${Math.min(100, ((data.income + data.tips) / goal) * 100)}%` }} />
              </div>
            </Card>
          ) : null}

          <div className="grid grid-cols-3 gap-2">
            <Card className="!p-3 text-center">
              <p className="text-xl font-semibold">{data.completed}</p>
              <p className="text-xs text-muted">citas</p>
            </Card>
            <Card className="!p-3 text-center">
              <p className="text-xl font-semibold">{formatMoney(data.tips)}</p>
              <p className="text-xs text-muted">propinas</p>
            </Card>
            <Card className="!p-3 text-center">
              <p className="text-xl font-semibold">{data.noShows}</p>
              <p className="text-xs text-muted">no vinieron</p>
            </Card>
          </div>
          {data.gifts.count > 0 && (
            <p className="flex items-center justify-between gap-3 rounded-2xl bg-sand/25 px-4 py-3 text-sm">
              <span>
                🎁 <strong>{data.gifts.count === 1 ? '1 cita de obsequio' : `${data.gifts.count} citas de obsequio`}</strong> en este período
              </span>
              <span className="shrink-0 text-muted">regalaste {formatMoney(data.gifts.value)}</span>
            </p>
          )}

          {Object.keys(data.byMethod).length > 0 && (
            <section>
              <SectionTitle>Cómo te pagaron</SectionTitle>
              <Card className="flex flex-col gap-2">
                {Object.entries(data.byMethod)
                  .sort((a, b) => b[1] - a[1])
                  .map(([m, v]) => (
                    <Bar key={m} label={methodLabel[m as keyof typeof methodLabel] ?? m} value={v} max={Math.max(...Object.values(data.byMethod))} />
                  ))}
              </Card>
            </section>
          )}

          {data.topServices.length > 0 && (
            <section>
              <SectionTitle>Servicios más pedidos</SectionTitle>
              <Card className="flex flex-col gap-2">
                {data.topServices.map(s => (
                  <Bar key={s.name} label={`${s.name} (${s.count})`} value={s.total} max={Math.max(...data.topServices.map(x => x.total), 1)} />
                ))}
              </Card>
            </section>
          )}

          {data.topClients.length > 0 && (
            <section>
              <SectionTitle>Mejores clientas</SectionTitle>
              <Card className="flex flex-col divide-y divide-nude/60 !py-1">
                {data.topClients.map((c, i) => (
                  <p key={c.id} className="flex justify-between py-2">
                    <span>
                      {i + 1}. {c.name}
                    </span>
                    <span className="font-semibold tabular-nums">{formatMoney(c.total)}</span>
                  </p>
                ))}
              </Card>
            </section>
          )}

          <section>
            <SectionTitle>Movimientos</SectionTitle>
            {data.payments.length + data.expenseList.length === 0 ? (
              <p className="px-1 text-sm text-muted">Sin movimientos en este periodo.</p>
            ) : (
              <ul className="flex flex-col overflow-hidden rounded-card bg-surface ring-1 ring-nude/60">
                {[...data.payments.map(p => ({ type: 'in' as const, at: p.paidAt, p })), ...data.expenseList.map(e => ({ type: 'out' as const, at: e.spentAt, e }))]
                  .sort((a, b) => b.at.localeCompare(a.at))
                  .map(row =>
                    row.type === 'in' ? (
                      <li key={row.p.id} className="flex items-center gap-3 border-b border-nude/50 px-4 py-2.5 last:border-0">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{row.p.clientName ?? 'Pago'}</span>
                          <span className="block text-xs text-muted">
                            {formatShortDate(row.p.paidAt)} · {methodLabel[row.p.method]} · {row.p.kind === 'deposit' ? 'abono' : row.p.kind === 'refund' ? 'devolución' : 'servicio'}
                            {row.p.tip ? ` · propina ${formatMoney(row.p.tip)}` : ''}
                          </span>
                        </span>
                        <span className={cx('font-semibold tabular-nums', row.p.amount < 0 ? 'text-danger' : 'text-sage')}>{formatMoney(row.p.amount + row.p.tip)}</span>
                        <IconButton
                          label="Borrar pago"
                          disabled={removePayment.isPending}
                          onClick={() => confirm('¿Borrar este pago? Úsalo solo si lo registraste por error.') && removePayment.mutate(row.p.id)}
                        >
                          {removePayment.isPending && removePayment.variables === row.p.id ? <Spinner /> : <Trash2 className="size-4 text-muted" />}
                        </IconButton>
                      </li>
                    ) : (
                      <li key={row.e.id} className="flex items-center gap-3 border-b border-nude/50 px-4 py-2.5 last:border-0">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{row.e.description || expenseLabels[row.e.category]}</span>
                          <span className="block text-xs text-muted">
                            {formatShortDate(row.e.spentAt)} · gasto · {expenseLabels[row.e.category]}
                          </span>
                        </span>
                        <span className="font-semibold text-danger tabular-nums">− {formatMoney(row.e.amount)}</span>
                        <IconButton label="Borrar gasto" disabled={removeExpense.isPending} onClick={() => removeExpense.mutate(row.e.id)}>
                          {removeExpense.isPending && removeExpense.variables === row.e.id ? <Spinner /> : <Trash2 className="size-4 text-muted" />}
                        </IconButton>
                      </li>
                    ),
                  )}
              </ul>
            )}
          </section>
        </div>
      )}
      <ExpenseSheet key={adding ? 'open' : 'closed'} open={adding} onClose={() => setAdding(false)} />
    </div>
  )
}

function Trend({ now, before, label }: { now: number; before: number; label: string }) {
  if (!before) return null
  const pct = Math.round(((now - before) / Math.abs(before)) * 100)
  const up = pct >= 0
  return (
    <p className="flex items-center gap-1.5 text-sm text-white/85">
      {up ? <TrendingUp className="size-4" /> : <TrendingDown className="size-4" />}
      {up ? '+' : ''}
      {pct}% frente a {label}
    </p>
  )
}

function Bar({ label, value, max }: { label: string; value: number; max: number }) {
  return (
    <div>
      <p className="flex justify-between gap-2 text-sm">
        <span className="truncate">{label}</span>
        <span className="font-semibold tabular-nums">{formatMoney(value)}</span>
      </p>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-blush">
        <div className="h-full rounded-full bg-wine/80" style={{ width: `${max > 0 ? Math.max(3, (value / max) * 100) : 0}%` }} />
      </div>
    </div>
  )
}

function ExpenseSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [amount, setAmount] = useState<number | null>(null)
  const [category, setCategory] = useState<ExpenseCategory>('supplies')
  const [description, setDescription] = useState('')
  const [day, setDay] = useState(todayLocal())
  const save = useAction(() => api('admin/expenses', { body: { amount, category, description, day } }), { success: 'Gasto guardado', invalidate: [['money']], onSuccess: onClose })
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Nuevo gasto"
      footer={
        <Button block size="lg" disabled={!amount} loading={save.isPending} onClick={() => save.mutate(undefined)}>
          Guardar gasto
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Valor" htmlFor="ex-amount">
          <MoneyInput id="ex-amount" value={amount} onChange={setAmount} autoFocus />
        </Field>
        <Field label="Categoría" htmlFor="ex-cat">
          <Picker
            id="ex-cat"
            label="Categoría del gasto"
            value={category}
            onChange={setCategory}
            options={(Object.keys(expenseLabels) as ExpenseCategory[]).map(k => ({ value: k, label: expenseLabels[k] }))}
          />
        </Field>
        <Field label="Descripción (opcional)" htmlFor="ex-desc">
          <TextInput id="ex-desc" value={description} onChange={e => setDescription(e.target.value)} placeholder="Ej.: esmaltes, base rubber" />
        </Field>
        <Field label="Fecha" htmlFor="ex-day">
          <TextInput id="ex-day" type="date" value={day} onChange={e => setDay(e.target.value)} />
        </Field>
      </div>
    </Sheet>
  )
}

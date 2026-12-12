import type { Supply, SupplyMovement } from '../shared/types'
import type { Env } from './env'
import { json } from './http'
import { fail, int, now, readBody, str, uid } from './lib'

/*
 * Supplies inventory: what Tatiana has (polish, files, cotton…), how much is left,
 * and a quick "used one / bought more" flow. A purchase with a price is also saved as an expense,
 * so it shows up in Dinero.
 */

export const supplyUnits = ['unidad', 'frasco', 'caja', 'paquete', 'rollo', 'par', 'ml', 'g'] as const
const plural: Record<string, string> = { unidad: 'unidades', frasco: 'frascos', caja: 'cajas', paquete: 'paquetes', rollo: 'rollos', par: 'pares' }
const amountText = (n: number, unit: string) => `${n.toLocaleString('es-CO')} ${n === 1 ? unit : (plural[unit] ?? unit)}`

const qty = (v: unknown, allowZero = false): number => {
  const n = typeof v === 'number' ? v : Number(v)
  if (!Number.isFinite(n) || n < 0 || (!allowZero && n === 0) || n > 100000) fail(400, 'Cantidad no válida')
  return Math.round(n * 100) / 100
}

const toSupply = (r: Record<string, unknown>): Supply => ({
  id: r.id as string,
  name: r.name as string,
  unit: r.unit as string,
  stock: r.stock as number,
  minStock: r.min_stock as number,
  unitCost: (r.unit_cost as number) ?? null,
  notes: (r.notes as string) ?? null,
  low: (r.min_stock as number) > 0 && (r.stock as number) <= (r.min_stock as number),
  lastPurchase: (r.last_purchase as string) ?? null,
})

async function getSupply(db: D1Database, id: string) {
  const r = await db
    .prepare("SELECT s.*, (SELECT MAX(at) FROM supply_movements m WHERE m.supply_id = s.id AND m.reason = 'purchase') AS last_purchase FROM supplies s WHERE s.id = ? AND s.active = 1")
    .bind(id)
    .first<Record<string, unknown>>()
  return r ? toSupply(r) : fail(404, 'Insumo no encontrado')
}

function fields(b: Record<string, unknown>) {
  const out: Record<string, unknown> = {}
  if ('name' in b) out.name = str(b.name, 80) ?? fail(400, 'Escribe el nombre del insumo')
  if ('unit' in b) out.unit = supplyUnits.includes(b.unit as (typeof supplyUnits)[number]) ? b.unit : 'unidad'
  if ('minStock' in b) out.min_stock = qty(b.minStock ?? 0, true)
  if ('unitCost' in b) out.unit_cost = b.unitCost == null ? null : Math.max(0, int(b.unitCost) ?? 0)
  if ('notes' in b) out.notes = str(b.notes, 500)
  return out
}

export async function suppliesRoute(request: Request, env: Env, path: string): Promise<Response> {
  const db = env.DB
  const method = request.method

  if (path === '' && method === 'GET') {
    const { results } = await db
      .prepare(
        "SELECT s.*, (SELECT MAX(at) FROM supply_movements m WHERE m.supply_id = s.id AND m.reason = 'purchase') AS last_purchase FROM supplies s WHERE s.active = 1 ORDER BY s.name COLLATE NOCASE",
      )
      .all<Record<string, unknown>>()
    return json(results.map(toSupply))
  }

  if (path === '' && method === 'POST') {
    const b = await readBody<Record<string, unknown>>(request)
    const f = fields(b)
    if (!f.name) fail(400, 'Escribe el nombre del insumo')
    const id = uid()
    const ts = now()
    const stock = qty(b.stock ?? 0, true)
    const stmts = [
      db
        .prepare('INSERT INTO supplies (id, name, unit, stock, min_stock, unit_cost, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(id, f.name, f.unit ?? 'unidad', stock, f.min_stock ?? 0, f.unit_cost ?? null, f.notes ?? null, ts, ts),
    ]
    if (stock > 0) stmts.push(db.prepare("INSERT INTO supply_movements (id, supply_id, qty, reason, note, at) VALUES (?, ?, ?, 'adjust', 'Cantidad inicial', ?)").bind(uid(), id, stock, ts))
    await db.batch(stmts)
    return json(await getSupply(db, id))
  }

  const m = /^([\w-]+)(?:\/(use|purchase|movements))?$/.exec(path)
  if (!m) return fail(404, 'Ruta no encontrada')
  const [, id, action] = m
  const current = await getSupply(db, id)
  const ts = now()

  if (!action && method === 'PATCH') {
    const b = await readBody<Record<string, unknown>>(request)
    const f = fields(b)
    const stmts: D1PreparedStatement[] = []
    if ('stock' in b) {
      const stock = qty(b.stock, true)
      const diff = Math.round((stock - current.stock) * 100) / 100
      if (diff !== 0) {
        f.stock = stock
        stmts.push(db.prepare("INSERT INTO supply_movements (id, supply_id, qty, reason, note, at) VALUES (?, ?, ?, 'adjust', 'Conteo', ?)").bind(uid(), id, diff, ts))
      }
    }
    if (Object.keys(f).length) {
      f.updated_at = ts
      stmts.unshift(db.prepare(`UPDATE supplies SET ${Object.keys(f).map(k => `${k} = ?`).join(', ')} WHERE id = ?`).bind(...Object.values(f), id))
    }
    if (stmts.length) await db.batch(stmts)
    return json(await getSupply(db, id))
  }

  if (!action && method === 'DELETE') {
    // Archived, not erased: purchases already counted in Dinero keep their history.
    await db.prepare('UPDATE supplies SET active = 0, updated_at = ? WHERE id = ?').bind(ts, id).run()
    return json({ ok: true })
  }

  if (action === 'use' && method === 'POST') {
    const b = await readBody<{ qty?: number }>(request)
    const n = Math.min(qty(b.qty ?? 1), current.stock)
    if (n <= 0) fail(400, `Ya no te quedan ${current.name.toLowerCase()}. Registra una compra.`)
    await db.batch([
      db.prepare('UPDATE supplies SET stock = ROUND(stock - ?, 2), updated_at = ? WHERE id = ?').bind(n, ts, id),
      db.prepare("INSERT INTO supply_movements (id, supply_id, qty, reason, at) VALUES (?, ?, ?, 'use', ?)").bind(uid(), id, -n, ts),
    ])
    return json(await getSupply(db, id))
  }

  if (action === 'purchase' && method === 'POST') {
    const b = await readBody<{ qty: number; total?: number | null; note?: string }>(request)
    const n = qty(b.qty)
    const total = b.total == null ? null : int(b.total)
    if (total != null && (total < 0 || total > 100_000_000)) fail(400, 'Valor no válido')
    const note = str(b.note, 200)
    const expenseId = total ? uid() : null
    const stmts: D1PreparedStatement[] = []
    if (expenseId)
      stmts.push(
        db
          .prepare("INSERT INTO expenses (id, category, description, amount, spent_at, created_at) VALUES (?, 'supplies', ?, ?, ?, ?)")
          .bind(expenseId, `${current.name} (${amountText(n, current.unit)})`, total, ts, ts),
      )
    stmts.push(
      db.prepare('UPDATE supplies SET stock = ROUND(stock + ?, 2), unit_cost = COALESCE(?, unit_cost), updated_at = ? WHERE id = ?').bind(n, total ? Math.round(total / n) : null, ts, id),
      db.prepare("INSERT INTO supply_movements (id, supply_id, qty, reason, expense_id, note, at) VALUES (?, ?, ?, 'purchase', ?, ?, ?)").bind(uid(), id, n, expenseId, note, ts),
    )
    await db.batch(stmts)
    return json(await getSupply(db, id))
  }

  if (action === 'movements' && method === 'GET') {
    const { results } = await db
      .prepare('SELECT m.*, e.amount AS expense_amount FROM supply_movements m LEFT JOIN expenses e ON e.id = m.expense_id WHERE m.supply_id = ? ORDER BY m.at DESC LIMIT 30')
      .bind(id)
      .all<Record<string, unknown>>()
    return json(
      results.map(
        (r): SupplyMovement => ({
          id: r.id as string,
          qty: r.qty as number,
          reason: r.reason as SupplyMovement['reason'],
          note: (r.note as string) ?? null,
          at: r.at as string,
          expenseAmount: (r.expense_amount as number) ?? null,
        }),
      ),
    )
  }

  return fail(404, 'Ruta no encontrada')
}

import { AlertCircle, Plus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { formatDuration, formatMoney } from '@shared/format'
import type { DepositRule, Service } from '@shared/types'
import { api } from '@/lib/api'
import { keys, useAction, useBootstrap } from '@/lib/queries'
import { Button, Card, cx, ErrorBox, Field, MoneyInput, Picker, SectionTitle, Sheet, Skeleton, SkeletonList, TextArea, TextInput, Toggle } from '@/components/ui'
import { SubPage } from './More'
import { galleryKey, useGallery } from './GalleryPage'
import { photoUrl } from '@shared/media'
import { PhotoUploadButton, Thumb } from '@/components/photos'

export function ServicesPage() {
  const { data, isPending, isError, refetch } = useBootstrap()
  const [editing, setEditing] = useState<Service | 'new' | null>(null)
  const [newCategory, setNewCategory] = useState('')
  const addCategory = useAction(() => api('admin/categories', { body: { name: newCategory } }), { success: 'Categoría creada', invalidate: [keys.bootstrap], onSuccess: () => setNewCategory('') })

  return (
    <SubPage wide title="Servicios y precios" intro="Lo que no tiene precio se muestra como “Precio a consultar” en tu página.">
      {isPending ? (
        <SkeletonList rows={6} />
      ) : isError ? (
        <ErrorBox message="No se pudieron cargar los servicios." onRetry={() => refetch()} />
      ) : (
        <>
          <Button icon={<Plus className="size-4" />} onClick={() => setEditing('new')}>
            Nuevo servicio
          </Button>
          {data.categories.map(c => {
            const list = data.services.filter(s => s.categoryId === c.id)
            return (
              <section key={c.id}>
                <SectionTitle>{c.name}</SectionTitle>
                <ul className="flex flex-col overflow-hidden rounded-card bg-surface ring-1 ring-nude/60 lg:grid lg:grid-cols-2 lg:gap-px lg:bg-nude/50 lg:[&>li:last-child:nth-child(odd)]:col-span-2">
                  {list.map(s => (
                    <li key={s.id} className="border-b border-nude/50 last:border-0 lg:border-0 lg:bg-surface">
                      <button
                        type="button"
                        onClick={() => setEditing(s)}
                        className={cx('flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-blush/40', !s.active && 'opacity-50')}
                      >
                        <span className="min-w-0">
                          <span className="block font-semibold">
                            {s.kind === 'addon' && <span className="text-muted">+ </span>}
                            {s.name}
                          </span>
                          <span className="flex items-center gap-1 text-sm text-muted">
                            {formatDuration(s.durationMin)}
                            {!s.durationConfirmed && (
                              <span className="inline-flex items-center gap-0.5 text-wine">
                                <AlertCircle className="size-3.5" /> por confirmar
                              </span>
                            )}
                            {!s.active && ' · oculto'}
                            {s.active && !s.bookableOnline && ' · solo tú lo agendas'}
                          </span>
                        </span>
                        <span className={cx('shrink-0 font-semibold tabular-nums', s.price == null && 'text-sm text-wine')}>{s.price == null ? 'Poner precio' : formatMoney(s.price)}</span>
                      </button>
                    </li>
                  ))}
                  {!list.length && <li className="px-4 py-3 text-sm text-muted">Sin servicios.</li>}
                </ul>
              </section>
            )
          })}
          <Card className="flex items-end gap-2">
            <Field label="Nueva categoría" htmlFor="new-cat">
              <TextInput id="new-cat" value={newCategory} onChange={e => setNewCategory(e.target.value)} placeholder="Ej.: Cejas y pestañas" />
            </Field>
            <Button variant="secondary" disabled={!newCategory.trim()} loading={addCategory.isPending} onClick={() => addCategory.mutate(undefined)}>
              Crear
            </Button>
          </Card>
        </>
      )}
      {editing && <ServiceSheet service={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </SubPage>
  )
}

const depositOptions: { value: DepositRule; label: string; hint: string }[] = [
  { value: 'inherit', label: 'Según mis reglas', hint: 'Usa la configuración general de abonos' },
  { value: 'always', label: 'Siempre pedir abono', hint: 'Para servicios largos o costosos' },
  { value: 'never', label: 'Nunca pedir abono', hint: '' },
]

function ServiceSheet({ service, onClose }: { service: Service | null; onClose: () => void }) {
  const { data } = useBootstrap()
  const [name, setName] = useState(service?.name ?? '')
  const [description, setDescription] = useState(service?.description ?? '')
  const [categoryId, setCategoryId] = useState(service?.categoryId ?? data?.categories[0]?.id ?? '')
  const [kind, setKind] = useState<'service' | 'addon'>(service?.kind ?? 'service')
  const [price, setPrice] = useState<number | null>(service?.price ?? null)
  const [duration, setDuration] = useState(String(service?.durationMin ?? 60))
  const [retouch, setRetouch] = useState(service?.retouchDays == null ? '' : String(service.retouchDays))
  const [online, setOnline] = useState(service?.bookableOnline ?? true)
  const [active, setActive] = useState(service?.active ?? true)
  const [depositRule, setDepositRule] = useState<DepositRule>(service?.depositRule ?? 'inherit')
  const body = {
    name,
    description: description || null,
    categoryId,
    kind,
    price,
    durationMin: Number(duration),
    durationConfirmed: true,
    retouchDays: retouch ? Number(retouch) : null,
    bookableOnline: online,
    active,
    depositRule,
  }
  const save = useAction(() => (service ? api(`admin/services/${service.id}`, { method: 'PATCH', body }) : api('admin/services', { body })), {
    success: 'Servicio guardado',
    invalidate: [keys.bootstrap, ['today']],
    onSuccess: onClose,
  })
  return (
    <Sheet
      open
      onClose={onClose}
      title={service ? 'Editar servicio' : 'Nuevo servicio'}
      footer={
        <Button block size="lg" disabled={!name.trim() || !Number(duration)} loading={save.isPending} onClick={() => save.mutate(undefined)}>
          Guardar
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Nombre" htmlFor="sv-name">
          <TextInput id="sv-name" value={name} onChange={e => setName(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Precio" htmlFor="sv-price" hint="Vacío = a consultar">
            <MoneyInput id="sv-price" value={price} onChange={setPrice} />
          </Field>
          <Field label="Duración (min)" htmlFor="sv-dur" hint="Lo que te demoras">
            <TextInput id="sv-dur" inputMode="numeric" value={duration} onChange={e => setDuration(e.target.value.replace(/\D/g, '').slice(0, 3))} />
          </Field>
        </div>
        <Field label="Categoría" htmlFor="sv-cat">
          <Picker id="sv-cat" label="Categoría" value={categoryId} onChange={setCategoryId} options={(data?.categories ?? []).map(c => ({ value: c.id, label: c.name }))} />
        </Field>
        <Field label="Tipo" htmlFor="sv-kind">
          <Picker
            id="sv-kind"
            label="Tipo"
            value={kind}
            onChange={setKind}
            options={[
              { value: 'service', label: 'Servicio principal' },
              { value: 'addon', label: 'Adicional', hint: 'Se agrega a un servicio (francés, cristales…)' },
            ]}
          />
        </Field>
        <Field label="Descripción (se ve en tu página)" htmlFor="sv-desc">
          <TextArea id="sv-desc" value={description} onChange={e => setDescription(e.target.value)} />
        </Field>
        <Field label="Días para el retoque (opcional)" htmlFor="sv-retouch" hint="Te avisa cuándo escribirle a la clienta. Ej.: 21">
          <TextInput id="sv-retouch" inputMode="numeric" value={retouch} onChange={e => setRetouch(e.target.value.replace(/\D/g, '').slice(0, 3))} />
        </Field>
        <Field label="Abono" htmlFor="sv-dep">
          <Picker id="sv-dep" label="Abono del servicio" value={depositRule} onChange={setDepositRule} options={depositOptions} />
        </Field>
        {service && kind === 'service' && <ServicePhotos serviceId={service.id} />}
        <Toggle checked={online} onChange={setOnline} label="Se puede reservar en línea" description="Si lo apagas, solo tú lo puedes agendar." />
        <Toggle checked={active} onChange={setActive} label="Activo" description="Apágalo para ocultarlo sin borrarlo. Puedes volver a activarlo cuando quieras." />
        {service && <DeleteService service={service} onDeleted={onClose} disabled={save.isPending} />}
      </div>
    </Sheet>
  )
}

function DeleteService({ service, onDeleted, disabled }: { service: Service; onDeleted: () => void; disabled: boolean }) {
  const [confirming, setConfirming] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (confirming) box.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [confirming])
  const remove = useAction(() => api(`admin/services/${service.id}`, { method: 'DELETE' }), {
    success: `${service.name} se eliminó`,
    invalidate: [keys.bootstrap, ['today'], galleryKey, ['public-catalog']],
    onSuccess: onDeleted,
  })
  if (!confirming)
    return (
      <Button variant="danger" icon={<Trash2 className="size-4" />} disabled={disabled} onClick={() => setConfirming(true)}>
        Eliminar servicio
      </Button>
    )
  return (
    <div ref={box}>
      <Card className="flex flex-col gap-3 text-sm ring-danger/30">
        <p className="font-semibold">¿Eliminar “{service.name}”?</p>
        <ul className="list-disc pl-5 text-muted">
          <li>Deja de salir en tu página y al agendar.</li>
          <li>Las citas que ya lo tienen no cambian: conservan el nombre y el precio.</li>
          <li>Sus fotos siguen en tu galería.</li>
        </ul>
        <p className="text-muted">Si solo quieres quitarlo por un tiempo, mejor apaga “Activo”.</p>
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" disabled={remove.isPending} onClick={() => setConfirming(false)}>
            No
          </Button>
          <Button variant="danger" className="flex-1" icon={<Trash2 className="size-4" />} loading={remove.isPending} onClick={() => remove.mutate(undefined)}>
            Sí, eliminar
          </Button>
        </div>
      </Card>
    </div>
  )
}

/** Photos of a service = gallery photos linked to it. She picks them from the gallery or uploads new ones. */
function ServicePhotos({ serviceId }: { serviceId: string }) {
  const gallery = useGallery()
  const [choosing, setChoosing] = useState(false)
  const toggle = useAction((g: { id: string; on: boolean }) => api(`admin/gallery/${g.id}`, { method: 'PATCH', body: { serviceId: g.on ? serviceId : null } }), {
    invalidate: [galleryKey, ['public-catalog']],
  })
  const mine = (gallery.data ?? []).filter(g => g.serviceId === serviceId)
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-semibold">Fotos de este servicio</p>
      {gallery.isPending ? (
        <Skeleton className="h-24" />
      ) : mine.length ? (
        <div className="grid grid-cols-4 gap-2">
          {mine.map(g => (
            <Thumb key={g.id} src={photoUrl(g.key, 'thumb')} alt={g.caption ?? ''} />
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted">Sin fotos todavía. Salen junto al servicio en tu página.</p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" onClick={() => setChoosing(true)}>
          Elegir de mi galería
        </Button>
        <PhotoUploadButton path={`admin/gallery?serviceId=${serviceId}`} invalidate={[galleryKey, ['public-catalog']]} label="Subir nueva" variant="secondary" />
      </div>
      <Sheet open={choosing} onClose={() => setChoosing(false)} title="Elige las fotos">
        <p className="mb-3 text-sm text-muted">Toca una foto para unirla o quitarla de este servicio.</p>
        <ul className="grid grid-cols-3 gap-2">
          {(gallery.data ?? []).map(g => {
            const on = g.serviceId === serviceId
            const busy = toggle.isPending && toggle.variables?.id === g.id
            return (
              <li key={g.id}>
                <button
                  type="button"
                  aria-pressed={on}
                  disabled={toggle.isPending}
                  onClick={() => toggle.mutate({ id: g.id, on: !on })}
                  className={cx('block w-full rounded-2xl p-0.5', on ? 'ring-3 ring-wine' : 'ring-1 ring-transparent')}
                >
                  <Thumb src={photoUrl(g.key, 'thumb')} alt={g.caption ?? ''} busy={busy} dim={!on && !!g.serviceId} />
                </button>
              </li>
            )
          })}
        </ul>
      </Sheet>
    </div>
  )
}

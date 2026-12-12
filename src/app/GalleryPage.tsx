import { useQuery } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, EyeOff, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { photoUrl } from '@shared/media'
import type { GalleryItem } from '@shared/types'
import { api } from '@/lib/api'
import { useAction, useBootstrap } from '@/lib/queries'
import { PhotoUploadButton, Thumb } from '@/components/photos'
import { Button, EmptyState, ErrorBox, Field, Picker, Sheet, Skeleton, TextInput, Toggle } from '@/components/ui'
import { SubPage } from './More'

export const galleryKey = ['gallery'] as const
export const useGallery = () => useQuery({ queryKey: galleryKey, queryFn: () => api<GalleryItem[]>('admin/gallery') })

export function GalleryPage() {
  const { data, isPending, isError, refetch } = useGallery()
  const [editing, setEditing] = useState<GalleryItem | null>(null)
  return (
    <SubPage wide title="Fotos y galería" intro="Estas fotos salen en “Mis trabajos” de tu página. Si unes una foto a un servicio, también sale junto a ese servicio.">
      <div className="flex flex-col gap-2">
        <PhotoUploadButton path="admin/gallery" invalidate={[galleryKey, ['public-catalog']]} />
        <p className="text-sm text-muted">Puedes elegir varias fotos a la vez. Se optimizan solas para que carguen rápido.</p>
      </div>
      {isPending ? (
        <div className="grid grid-cols-3 gap-2">
          {Array.from({ length: 9 }, (_, i) => (
            <Skeleton key={i} className="aspect-[4/5]" />
          ))}
        </div>
      ) : isError ? (
        <ErrorBox message="No se pudieron cargar las fotos." onRetry={() => refetch()} />
      ) : data.length ? (
        <ul className="grid grid-cols-3 gap-2 md:grid-cols-4 lg:grid-cols-6 lg:gap-3">
          {data.map(g => (
            <li key={g.id}>
              <button type="button" onClick={() => setEditing(g)} className="relative block w-full" aria-label={`Editar foto${g.caption ? `: ${g.caption}` : ''}`}>
                <Thumb src={photoUrl(g.key, 'thumb')} alt={g.caption ?? ''} dim={!g.visible} />
                {!g.visible && (
                  <span className="absolute inset-0 grid place-items-center text-ink">
                    <EyeOff className="size-6" />
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="Aún no hay fotos">Sube tus mejores trabajos: son lo primero que miran tus clientas.</EmptyState>
      )}
      {editing && data && <PhotoSheet item={editing} list={data} onClose={() => setEditing(null)} />}
    </SubPage>
  )
}

function PhotoSheet({ item, list, onClose }: { item: GalleryItem; list: GalleryItem[]; onClose: () => void }) {
  const { data: boot } = useBootstrap()
  const [caption, setCaption] = useState(item.caption ?? '')
  const [serviceId, setServiceId] = useState<string>(item.serviceId ?? '')
  const [visible, setVisible] = useState(item.visible)
  const invalidate = [galleryKey, ['public-catalog']]
  const save = useAction(() => api(`admin/gallery/${item.id}`, { method: 'PATCH', body: { caption, serviceId: serviceId || null, visible } }), { success: 'Foto guardada', invalidate, onSuccess: onClose })
  const remove = useAction(() => api(`admin/gallery/${item.id}`, { method: 'DELETE' }), { success: 'Foto borrada', invalidate, onSuccess: onClose })
  const idx = list.findIndex(g => g.id === item.id)
  const move = useAction(
    (dir: -1 | 1) => {
      const ids = list.map(g => g.id)
      const j = idx + dir
      ;[ids[idx], ids[j]] = [ids[j], ids[idx]]
      return api('admin/gallery/order', { body: { ids } })
    },
    { invalidate, onSuccess: onClose },
  )
  const [confirmDelete, setConfirmDelete] = useState(false)
  const serviceOptions = [{ value: '', label: 'Ninguno' }, ...(boot?.services.filter(s => s.active && s.kind === 'service').map(s => ({ value: s.id, label: s.name })) ?? [])]

  return (
    <Sheet
      open
      onClose={onClose}
      title="Foto"
      footer={
        <Button block size="lg" loading={save.isPending} onClick={() => save.mutate(undefined)}>
          Guardar
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <img src={photoUrl(item.key, 'full')} alt={item.caption ?? ''} className="max-h-[45dvh] w-full rounded-card object-contain" />
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" icon={<ArrowUp className="size-4" />} disabled={idx <= 0 || move.isPending} loading={move.isPending && move.variables === -1} onClick={() => move.mutate(-1)}>
            Antes
          </Button>
          <Button variant="secondary" size="sm" icon={<ArrowDown className="size-4" />} disabled={idx >= list.length - 1 || move.isPending} loading={move.isPending && move.variables === 1} onClick={() => move.mutate(1)}>
            Después
          </Button>
        </div>
        <Field label="Descripción" htmlFor="ph-caption" hint="Ej.: francés con hoja de oro. Ayuda a las clientas y a Google.">
          <TextInput id="ph-caption" value={caption} onChange={e => setCaption(e.target.value)} />
        </Field>
        <Field label="¿De qué servicio es?" htmlFor="ph-service" hint="Así sale junto al servicio y “Quiero algo así” lo deja elegido.">
          <Picker id="ph-service" label="Servicio de la foto" value={serviceId} onChange={setServiceId} options={serviceOptions} />
        </Field>
        <Toggle checked={visible} onChange={setVisible} label="Mostrar en mi página" />
        {confirmDelete ? (
          <div className="flex flex-col gap-2 rounded-2xl bg-danger/8 p-4">
            <p className="text-sm">¿Borrar esta foto de la galería?</p>
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
                No
              </Button>
              <Button className="flex-1 !bg-danger !text-white" loading={remove.isPending} onClick={() => remove.mutate(undefined)}>
                Sí, borrar
              </Button>
            </div>
          </div>
        ) : (
          <Button variant="danger" icon={<Trash2 className="size-4" />} onClick={() => setConfirmDelete(true)}>
            Borrar foto
          </Button>
        )}
      </div>
    </Sheet>
  )
}

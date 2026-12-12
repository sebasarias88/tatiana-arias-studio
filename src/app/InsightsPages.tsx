import { useQuery } from '@tanstack/react-query'
import { Copy, Database, Images, Navigation, MessageCircle } from 'lucide-react'
import { useState } from 'react'
import { dayToIso, formatShortDate } from '@shared/format'
import type { CountRow, StorageSummary, VisitsSummary } from '@shared/types'
import { api } from '@/lib/api'
import { useAction } from '@/lib/queries'
import { useToast } from '@/components/toast'
import { Button, Card, cx, ErrorBox, Picker, SectionTitle, Segmented, Skeleton } from '@/components/ui'
import { SubPage } from './More'

const sourceLabel: Record<string, string> = { instagram: 'Instagram', whatsapp: 'WhatsApp', google: 'Google', facebook: 'Facebook', tiktok: 'TikTok', direct: 'Link directo', other: 'Otro' }
const deviceLabel: Record<string, string> = { mobile: 'Celular', tablet: 'Tablet', desktop: 'Computador' }
const sectionLabel: Record<string, string> = { trabajos: 'Mis trabajos (galería)', servicios: 'Servicios y precios', estudio: 'Mi estudio', horario: 'Horario y políticas', ubicacion: 'Mapa (cómo llegar)' }

function Bars({ rows, labels, total }: { rows: CountRow[]; labels?: Record<string, string>; total?: number }) {
  const max = Math.max(1, total ?? 0, ...rows.map(r => r.n))
  if (!rows.length) return <p className="text-sm text-muted">Aún sin datos.</p>
  return (
    <div className="flex flex-col gap-2.5">
      {rows.map(r => (
        <div key={r.label}>
          <p className="flex justify-between gap-2 text-sm">
            <span className="truncate">{labels?.[r.label] ?? r.label}</span>
            <span className="font-semibold tabular-nums">{r.n}</span>
          </p>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-blush">
            <div className="h-full rounded-full bg-wine/80" style={{ width: `${Math.max(3, (r.n / max) * 100)}%` }} />
          </div>
        </div>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------- visits

export function VisitsPage() {
  const [days, setDays] = useState<'1' | '7' | '30' | '90'>('7')
  const q = useQuery({ queryKey: ['visits', days], queryFn: () => api<VisitsSummary>(`admin/visits?days=${days}`), placeholderData: p => p, refetchInterval: 60_000 })
  const toast = useToast()
  const igLink = `${location.origin}/?src=instagram`
  const d = q.data
  return (
    <SubPage title="Visitas" intro="Cuántas personas entran a tu página, de dónde vienen y qué miran. Es anónimo: no se guarda quién es cada persona (las que reservan sí quedan en Clientas).">
      <Segmented
        label="Periodo"
        value={days}
        onChange={setDays}
        options={[
          { value: '1', label: 'Hoy' },
          { value: '7', label: '7 días' },
          { value: '30', label: '30 días' },
          { value: '90', label: '90 días' },
        ]}
      />
      {q.isPending ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-32" />
          <Skeleton className="h-48" />
        </div>
      ) : q.isError || !d ? (
        <ErrorBox message="No se pudieron cargar las visitas." onRetry={() => q.refetch()} />
      ) : (
        <div className={cx('flex flex-col gap-5 transition-opacity', q.isFetching && 'opacity-60')} aria-busy={q.isFetching || undefined}>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Card className="!p-3 text-center">
              <p className="text-2xl font-semibold tabular-nums">{d.visitors}</p>
              <p className="text-xs text-muted">personas</p>
            </Card>
            <Card className="!p-3 text-center">
              <p className="text-2xl font-semibold tabular-nums">{d.funnel[d.funnel.length - 1].n}</p>
              <p className="text-xs text-muted">reservaron</p>
            </Card>
            <Card className="!p-3 text-center">
              <p className="flex items-center justify-center gap-1 text-2xl font-semibold tabular-nums">
                <MessageCircle className="size-4 text-whatsapp" />
                {d.whatsappClicks}
              </p>
              <p className="text-xs text-muted">te escribieron</p>
            </Card>
            <Card className="!p-3 text-center">
              <p className="flex items-center justify-center gap-1 text-2xl font-semibold tabular-nums">
                <Navigation className="size-4 text-wine" />
                {d.directionsClicks}
              </p>
              <p className="text-xs text-muted">buscaron cómo llegar</p>
            </Card>
          </div>

          {d.byDay.length > 1 && (
            <section>
              <SectionTitle>Personas por día</SectionTitle>
              <Card>
                <div className="flex h-32 items-end gap-[3px]" role="img" aria-label="Personas por día">
                  {d.byDay.map(b => {
                    const max = Math.max(1, ...d.byDay.map(x => x.n))
                    return <div key={b.day} title={`${formatShortDate(dayToIso(b.day))}: ${b.n}`} className="flex-1 rounded-t-md bg-wine/80" style={{ height: `${Math.max(2, (b.n / max) * 100)}%` }} />
                  })}
                </div>
                <p className="mt-2 flex justify-between text-xs text-muted">
                  <span>{formatShortDate(dayToIso(d.from))}</span>
                  <span>{formatShortDate(dayToIso(d.to))}</span>
                </p>
              </Card>
            </section>
          )}

          <section>
            <SectionTitle>Del interés a la reserva</SectionTitle>
            <Card>
              <Bars rows={d.funnel.map(f => ({ label: f.step, n: f.n }))} total={d.visitors} />
            </Card>
          </section>

          <section>
            <SectionTitle>De dónde vienen</SectionTitle>
            <Card>
              <Bars rows={d.sources} labels={sourceLabel} />
            </Card>
          </section>

          <section>
            <SectionTitle>Ciudades</SectionTitle>
            <Card>
              <Bars rows={d.cities} />
              <p className="mt-3 text-xs text-muted">Aproximado según la conexión a internet de cada persona.</p>
            </Card>
          </section>

          <section>
            <SectionTitle>Qué miran</SectionTitle>
            <Card>
              <Bars rows={d.sections} labels={sectionLabel} />
            </Card>
          </section>

          {d.servicesPicked.length > 0 && (
            <section>
              <SectionTitle>Servicios que eligen al reservar</SectionTitle>
              <Card>
                <Bars rows={d.servicesPicked} />
              </Card>
            </section>
          )}

          <section>
            <SectionTitle>Desde qué equipo</SectionTitle>
            <Card>
              <Bars rows={d.devices} labels={deviceLabel} />
            </Card>
          </section>
        </div>
      )}
      <Card className="flex flex-col gap-2 !bg-blush">
        <p className="font-semibold">Tu link para la bio de Instagram</p>
        <p className="text-sm break-all text-muted">{igLink}</p>
        <p className="text-sm text-muted">Con este link sabrás exactamente cuántas personas llegan desde Instagram.</p>
        <Button
          variant="secondary"
          size="sm"
          icon={<Copy className="size-4" />}
          onClick={() =>
            navigator.clipboard
              .writeText(igLink)
              .then(() => toast('Link copiado'))
              .catch(() => toast('No se pudo copiar', 'error'))
          }
        >
          Copiar link
        </Button>
      </Card>
    </SubPage>
  )
}

// ---------------------------------------------------------------- storage

const mb = (b: number) => (b < 1024 * 1024 ? `${Math.max(0.1, b / 1024 / 1024).toFixed(1)} MB` : b < 1024 ** 3 ? `${Math.round(b / 1024 / 1024)} MB` : `${(b / 1024 ** 3).toFixed(2)} GB`)

function Usage({ icon, title, used, limit, detail }: { icon: React.ReactNode; title: string; used: number; limit: number; detail: string }) {
  const pct = Math.min(100, (used / limit) * 100)
  const tone = pct >= 90 ? 'bg-danger' : pct >= 75 ? 'bg-sand' : 'bg-sage'
  return (
    <Card className="flex flex-col gap-2">
      <p className="flex items-center gap-2 font-semibold">
        {icon} {title}
      </p>
      <div className="h-3 overflow-hidden rounded-full bg-blush" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} aria-label={title}>
        <div className={cx('h-full rounded-full', tone)} style={{ width: `${Math.max(1, pct)}%` }} />
      </div>
      <p className="flex justify-between text-sm">
        <span>
          {mb(used)} de {mb(limit)}
        </span>
        <span className="font-semibold">{pct < 1 ? '< 1' : Math.round(pct)}%</span>
      </p>
      <p className="text-sm text-muted">{detail}</p>
    </Card>
  )
}

export function StoragePage() {
  const q = useQuery({ queryKey: ['storage'], queryFn: () => api<StorageSummary>('admin/storage') })
  const d = q.data
  const pctMax = d ? Math.max(d.database.bytes / d.database.limit, d.photos.bytes / d.photos.limit) * 100 : 0
  return (
    <SubPage title="Almacenamiento" intro="El espacio gratis de tu cuenta. Si se llena, aquí puedes liberar espacio.">
      {q.isPending ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
        </div>
      ) : q.isError || !d ? (
        <ErrorBox message="No se pudo revisar el almacenamiento." onRetry={() => q.refetch()} />
      ) : (
        <>
          <p className={cx('rounded-card px-4 py-3 text-sm', pctMax >= 75 ? 'bg-sand/30' : 'bg-sage/15')}>
            {pctMax >= 90 ? '⚠️ Casi lleno: libera espacio abajo.' : pctMax >= 75 ? 'Vas por buen camino, pero conviene liberar algo de espacio pronto.' : '✅ Tienes espacio de sobra. No necesitas hacer nada.'}
          </p>
          <Usage
            icon={<Database className="size-5 text-wine" />}
            title="Datos (citas, clientas, dinero, visitas)"
            used={d.database.bytes}
            limit={d.database.limit}
            detail={`${d.counts.clients} clientas · ${d.counts.appointments} citas · ${d.counts.payments} pagos · ${d.counts.visits.toLocaleString('es-CO')} registros de visitas`}
          />
          <Usage icon={<Images className="size-5 text-wine" />} title="Fotos" used={d.photos.bytes} limit={d.photos.limit} detail={`${d.photos.files} fotos subidas · ${d.counts.galleryPhotos} en la galería · ${d.counts.appointmentPhotos} de resultados de citas`} />

          <section className="flex flex-col gap-3">
            <SectionTitle>Liberar espacio</SectionTitle>
            <p className="px-1 text-sm text-muted">Tus clientas, citas y pagos nunca se borran desde aquí: son tu historial.</p>
            <Cleanup
              target="visits"
              title="Registros de visitas viejos"
              hint={d.oldestVisit ? `Los más viejos son del ${formatShortDate(dayToIso(d.oldestVisit))}.` : 'Aún no hay visitas registradas.'}
              options={[
                { value: '90', label: 'Más de 3 meses' },
                { value: '180', label: 'Más de 6 meses' },
                { value: '365', label: 'Más de 1 año' },
              ]}
            />
            <Cleanup
              target="appointmentPhotos"
              title="Fotos de resultados viejas"
              hint="Las que también están en tu galería no se borran."
              options={[
                { value: '180', label: 'Más de 6 meses' },
                { value: '365', label: 'Más de 1 año' },
                { value: '730', label: 'Más de 2 años' },
              ]}
            />
            <Cleanup
              target="messages"
              title="Registro de mensajes enviados"
              hint="Solo es la marca de “enviado” en los botones de WhatsApp."
              options={[
                { value: '90', label: 'Más de 3 meses' },
                { value: '180', label: 'Más de 6 meses' },
              ]}
            />
          </section>
        </>
      )}
    </SubPage>
  )
}

function Cleanup({ target, title, hint, options }: { target: string; title: string; hint: string; options: { value: string; label: string }[] }) {
  const [older, setOlder] = useState(options[options.length - 1].value)
  const [confirm, setConfirm] = useState(false)
  const run = useAction(() => api<{ removed: number }>('admin/storage/cleanup', { body: { target, olderThanDays: Number(older) } }), {
    invalidate: [['storage'], ['gallery'], ['client'], ['appointment-photos']],
    success: r => (r.removed ? `Listo: ${r.removed} borrados` : 'No había nada para borrar'),
    onSuccess: () => setConfirm(false),
  })
  return (
    <Card className="flex flex-col gap-3">
      <div>
        <p className="font-semibold">{title}</p>
        <p className="text-sm text-muted">{hint}</p>
      </div>
      <Picker label={title} value={older} onChange={setOlder} options={options} />
      {confirm ? (
        <div className="flex gap-2">
          <Button variant="ghost" onClick={() => setConfirm(false)}>
            Cancelar
          </Button>
          <Button className="flex-1 !bg-danger !text-white" loading={run.isPending} onClick={() => run.mutate(undefined)}>
            Sí, borrar
          </Button>
        </div>
      ) : (
        <Button variant="danger" onClick={() => setConfirm(true)}>
          Borrar
        </Button>
      )}
    </Card>
  )
}

import { Brush, CalendarPlus, Clock, Eraser, Eye, Gem, Hand, Layers, MapPin, MessageCircle, Navigation, PenTool, Plus, Sparkles, type LucideIcon } from 'lucide-react'
import { googleDirectionsUrl, mapEmbedUrl, mapQuery, wazeUrl } from '@shared/maps'
import { searchKey } from '@shared/phone'
import { useMemo, useState } from 'react'
import { formatDuration, formatMoney } from '@shared/format'
import { holidayName } from '@shared/holidays'
import { photoSrcSet, photoUrl } from '@shared/media'
import { whatsappUrl } from '@shared/messages'
import { localMinutes, todayLocal, weekday } from '@shared/time'
import type { PublicCatalog, Service, WorkingRange } from '@shared/types'
import { Button, cx, Sheet, Skeleton } from '@/components/ui'
import { track } from './track'

// ---------------------------------------------------------------- hero

export function Hero({ catalog, onBook }: { catalog: PublicCatalog | undefined; onBook: () => void }) {
  const c = catalog
  const status = c ? todayStatus(c.hours) : null
  return (
    <header className="relative md:mx-auto md:grid md:max-w-5xl md:grid-cols-[1fr_0.85fr] md:items-center md:gap-14 md:px-6 md:pt-14 md:pb-16">
      {/* Photo: full-bleed on the phone, a tall card on desktop */}
      <div className="relative md:order-2">
        <img
          src="/images/tatiana-640.webp"
          srcSet="/images/tatiana-640.webp 640w, /images/tatiana-1080.webp 1080w"
          sizes="(min-width: 768px) 440px, 100vw"
          width={640}
          height={800}
          fetchPriority="high"
          alt="Tatiana Arias sonriendo en su estudio de uñas"
          className="h-[min(64svh,560px)] w-full rounded-b-[2.5rem] object-cover object-[50%_18%] md:aspect-[4/5] md:h-auto md:rounded-[2.5rem] md:shadow-xl md:shadow-wine/10"
        />
        {/* Soft fade into the page so the title can sit on the photo's lower edge */}
        <div aria-hidden className="absolute inset-x-0 bottom-0 h-2/5 rounded-b-[2.5rem] bg-gradient-to-t from-cream via-cream/75 to-transparent md:hidden" />
        <p className="absolute top-[max(1rem,env(safe-area-inset-top))] left-4 rounded-full bg-cream/85 px-3.5 py-1.5 text-[11px] font-semibold tracking-[0.18em] text-ink uppercase backdrop-blur md:hidden">
          {c?.business.city ?? 'Armenia, Quindío'}
        </p>
      </div>

      <div className="relative z-10 -mt-24 px-6 md:order-1 md:mt-0 md:px-0">
        <p className="hidden text-xs tracking-[0.28em] text-muted uppercase md:block">{c?.business.city ?? 'Armenia, Quindío'} · Manicurista</p>
        <h1 className="font-display text-[3.4rem] leading-[0.92] font-semibold text-ink md:mt-4 md:text-7xl">
          Tatiana Arias
          <span className="block font-medium text-wine italic">Estudio</span>
        </h1>
        <p className="mt-4 max-w-md text-[17px] leading-relaxed text-muted">{c?.business.tagline ?? 'Manos y pies con amor y detalle'}.</p>
        {status && (
          <p className="mt-3 inline-flex items-center gap-2 rounded-full bg-surface px-3 py-1.5 text-sm ring-1 ring-nude/70">
            <span className={cx('size-2 rounded-full', status.open ? 'bg-sage' : 'bg-muted/50')} aria-hidden />
            {status.text}
          </p>
        )}
        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <Button size="lg" onClick={onBook} disabled={!c} icon={<CalendarPlus className="size-5" />}>
            Reservar mi cita
          </Button>
          {c && (
            <a
              href={whatsappUrl(c.business.whatsapp, 'Hola Tatiana 💅🏻 quiero información para una cita')}
              onClick={() => track('whatsapp', 'portada')}
              target="_blank"
              rel="noopener"
              className="inline-flex h-13 items-center justify-center gap-2 rounded-full bg-surface px-5 font-semibold ring-1 ring-nude"
            >
              <MessageCircle className="size-5 text-whatsapp" /> Escribir por WhatsApp
            </a>
          )}
        </div>
      </div>
    </header>
  )
}

// ---------------------------------------------------------------- hours

const dayNames = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']

/** "8 a. m.", "12 m.", "6:30 p. m." */
function shortTime(min: number) {
  const h = Math.floor(min / 60)
  const m = min % 60
  if (h === 12 && m === 0) return '12 m.'
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${h12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'a. m.' : 'p. m.'}`
}

function shortRange(r: WorkingRange) {
  const a = shortTime(r.startMin)
  const b = shortTime(r.endMin)
  // "1 – 6 p. m." when both are in the afternoon
  if (r.startMin >= 13 * 60 && r.endMin >= 13 * 60) return `${a.replace(' p. m.', '')} – ${b}`
  if (r.endMin < 12 * 60) return `${a.replace(' a. m.', '')} – ${b}`
  return `${a} – ${b}`
}

/** Groups consecutive days that share the same hours: "Lunes a sábado". */
function groupDays(hours: WorkingRange[]) {
  const order = [1, 2, 3, 4, 5, 6, 0]
  const key = (wd: number) =>
    hours
      .filter(h => h.weekday === wd)
      .sort((a, b) => a.startMin - b.startMin)
      .map(h => `${h.startMin}-${h.endMin}`)
      .join(',')
  const groups: { days: number[]; ranges: WorkingRange[] }[] = []
  for (const wd of order) {
    const last = groups[groups.length - 1]
    if (last && key(last.days[0]) === key(wd)) last.days.push(wd)
    else groups.push({ days: [wd], ranges: hours.filter(h => h.weekday === wd).sort((a, b) => a.startMin - b.startMin) })
  }
  return groups.map(g => ({
    label: g.days.length === 1 ? dayNames[g.days[0]] : g.days.length === 2 ? `${dayNames[g.days[0]]} y ${dayNames[g.days[1]]}` : `${dayNames[g.days[0]]} a ${dayNames[g.days[g.days.length - 1]]}`,
    ranges: g.ranges,
  }))
}

function todayStatus(hours: WorkingRange[]) {
  const today = todayLocal()
  const now = localMinutes(Date.now())
  const ranges = holidayName(today) ? [] : hours.filter(h => h.weekday === weekday(today)).sort((a, b) => a.startMin - b.startMin)
  const current = ranges.find(r => now >= r.startMin && now < r.endMin)
  if (current) return { open: true, text: `Abierto hoy hasta las ${shortTime(ranges[ranges.length - 1].endMin)}` }
  const later = ranges.find(r => r.startMin > now)
  if (later) return { open: false, text: `Hoy abre a las ${shortTime(later.startMin)}` }
  return { open: false, text: 'Reserva en línea las 24 horas' }
}

export function HoursCard({ catalog: c }: { catalog: PublicCatalog }) {
  const groups = useMemo(() => groupDays(c.hours), [c.hours])
  return (
    <div className="rounded-card bg-surface p-6 ring-1 ring-nude/60">
      <h2 className="font-display text-3xl font-semibold">Horario</h2>
      <ul className="mt-5 flex flex-col gap-4">
        {groups.map(g => (
          <li key={g.label} className="flex flex-col gap-2">
            <span className="text-sm font-semibold first-letter:uppercase">{g.label}</span>
            {g.ranges.length ? (
              <span className="flex flex-wrap gap-2">
                {g.ranges.map(r => (
                  <span key={r.id} className="rounded-full bg-blush px-3 py-1 text-sm font-medium text-wine tabular-nums">
                    {shortRange(r)}
                  </span>
                ))}
              </span>
            ) : (
              <span className="text-sm text-muted">Cerrado</span>
            )}
          </li>
        ))}
      </ul>
      {mapQuery(c.business) ? (
        <a href="#ubicacion" className="mt-5 flex items-start gap-2 border-t border-nude/60 pt-4 text-sm font-medium text-wine">
          <MapPin className="mt-0.5 size-4 shrink-0" />
          <span>
            {c.business.address}, {c.business.city} · <span className="underline">Ver mapa</span>
          </span>
        </a>
      ) : (
        <p className="mt-5 flex items-start gap-2 border-t border-nude/60 pt-4 text-sm text-muted">
          <MapPin className="mt-0.5 size-4 shrink-0" />
          {c.business.city}
        </p>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- services

export function ServicesSection({ catalog: c, loading, onBook }: { catalog: PublicCatalog | undefined; loading: boolean; onBook: (serviceId: string | null) => void }) {
  const [tab, setTab] = useState<string | null>(null)
  const [detail, setDetail] = useState<Service | null>(null)
  const mainCats = c ? c.categories.filter(cat => c.services.some(s => s.categoryId === cat.id && s.kind === 'service')) : []
  const active = tab ?? mainCats[0]?.id ?? null
  const list = c ? c.services.filter(s => s.categoryId === active && s.kind === 'service') : []
  const addons = c ? c.services.filter(s => s.kind === 'addon') : []
  const photoOf = (id: string) => c?.gallery.find(g => g.serviceId === id) ?? null

  return (
    <section aria-labelledby="services-title" data-track="servicios">
      <h2 id="services-title" className="font-display text-4xl font-semibold">
        Servicios
      </h2>
      <p className="mt-1 text-muted">Toca un servicio para ver más o reservarlo.</p>
      {loading || !c ? (
        <div className="mt-5 flex flex-col gap-2">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-20" />
          ))}
        </div>
      ) : (
        <>
          <div role="tablist" aria-label="Categorías" className="-mx-6 mt-5 flex scroll-px-6 gap-2 overflow-x-auto px-6 py-1 [scrollbar-width:none] md:mx-0 md:px-0">
            {mainCats.map(cat => (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={active === cat.id}
                onClick={() => setTab(cat.id)}
                className={cx('h-10 shrink-0 rounded-full px-5 text-sm font-semibold ring-1 transition-colors', active === cat.id ? 'bg-wine text-white ring-wine' : 'bg-surface text-ink ring-nude')}
              >
                {cat.name}
              </button>
            ))}
          </div>
          <ul className="mt-4 grid gap-2 md:grid-cols-2" role="tabpanel">
            {list.map(s => {
              const ph = photoOf(s.id)
              return (
                <li key={s.id}>
                  <button type="button" onClick={() => setDetail(s)} className="flex w-full items-center gap-3.5 rounded-2xl bg-surface p-3 text-left ring-1 ring-nude/60 transition-colors hover:bg-blush/40">
                    {ph ? (
                      <img src={photoUrl(ph.key, 'thumb')} alt="" width={56} height={56} loading="lazy" className="size-14 shrink-0 rounded-xl object-cover" />
                    ) : (
                      <span className="grid size-14 shrink-0 place-items-center rounded-xl bg-blush text-wine" aria-hidden>
                        <Sparkles className="size-5" />
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 font-semibold leading-snug">{s.name}</span>
                      <span className="mt-0.5 flex items-center gap-1 text-xs text-muted">
                        <Clock className="size-3.5" /> {formatDuration(s.durationMin)}
                      </span>
                    </span>
                    <span className={cx('shrink-0 text-right font-semibold tabular-nums', s.price == null && 'max-w-20 text-xs font-medium text-muted')}>{s.price == null ? 'Consultar' : formatMoney(s.price)}</span>
                  </button>
                </li>
              )
            })}
          </ul>
          {addons.length > 0 && <AddonsCard addons={addons} />}
          <ServiceSheet catalog={c} service={detail} onClose={() => setDetail(null)} onBook={id => (setDetail(null), onBook(id))} />
        </>
      )}
    </section>
  )
}

// ---------------------------------------------------------------- add-ons

/** Icon by name, so add-ons Tatiana creates later also get a fitting one. */
const addonIcons: [RegExp, LucideIcon][] = [
  [/retir/, Eraser],
  [/frances|french/, PenTool],
  [/decor|disen|mano alzada/, Brush],
  [/cristal|piedra|aplicac|strass/, Gem],
  [/gato|cat ?eye/, Eye],
  [/croma|reflect|espejo|chrome/, Sparkles],
  [/relieve|3d/, Layers],
]
const addonIcon = (name: string) => addonIcons.find(([re]) => re.test(searchKey(name)))?.[1] ?? Plus

function AddonsCard({ addons }: { addons: Service[] }) {
  return (
    <div className="mt-8 rounded-card bg-blush/60 p-5 md:p-6">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h3 className="font-display text-2xl font-semibold md:text-3xl">Adicionales</h3>
          <p className="mt-0.5 text-sm text-muted">Súmalos a cualquier servicio. Los eliges al reservar.</p>
        </div>
      </div>
      <ul className="mt-4 grid overflow-hidden rounded-2xl bg-surface ring-1 ring-nude/50 md:grid-cols-2">
        {addons.map(a => {
          const Icon = addonIcon(a.name)
          return (
            <li key={a.id} className="flex items-center gap-3 border-b border-nude/50 px-3.5 py-3 last:border-0 md:[&:nth-last-child(2):nth-child(odd)]:border-0 md:odd:border-r">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-blush text-wine" aria-hidden>
                <Icon className="size-[18px]" strokeWidth={1.75} />
              </span>
              <span className="min-w-0 flex-1 text-[15px] leading-snug font-medium">{a.name}</span>
              <span className={cx('shrink-0 text-right text-sm tabular-nums', a.price == null ? 'text-muted' : 'font-semibold text-wine')}>{a.price == null ? 'Consultar' : `+ ${formatMoney(a.price)}`}</span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function ServiceSheet({ catalog: c, service, onClose, onBook }: { catalog: PublicCatalog; service: Service | null; onClose: () => void; onBook: (id: string) => void }) {
  const photos = service ? c.gallery.filter(g => g.serviceId === service.id) : []
  return (
    <Sheet
      open={!!service}
      onClose={onClose}
      title={service?.name ?? ''}
      footer={
        service && (
          <Button size="lg" block icon={<CalendarPlus className="size-5" />} onClick={() => onBook(service.id)}>
            Reservar este servicio
          </Button>
        )
      }
    >
      {service && (
        <div className="flex flex-col gap-4">
          {photos.length > 0 && (
            <ul className="-mx-5 flex snap-x scroll-px-5 gap-2 overflow-x-auto px-5 [scrollbar-width:none]">
              {photos.map(p => (
                <li key={p.id} className="w-[70%] shrink-0 snap-start">
                  <img src={photoUrl(p.key, 'thumb')} srcSet={photoSrcSet(p.key)} sizes="70vw" alt={p.caption ?? service.name} className="aspect-[4/5] w-full rounded-card object-cover" />
                </li>
              ))}
            </ul>
          )}
          <div className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-1.5 text-muted">
              <Clock className="size-4" /> {formatDuration(service.durationMin)} aprox.
            </span>
            <span className="text-xl font-semibold">{service.price == null ? 'Precio a consultar' : formatMoney(service.price)}</span>
          </div>
          {service.description && <p className="leading-relaxed">{service.description}</p>}
        </div>
      )}
    </Sheet>
  )
}

// ---------------------------------------------------------------- location

const linkBase = 'inline-flex h-12 items-center justify-center gap-2 rounded-full px-5 text-[15px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wine'

/** Map + "how to get there". Only shown once the studio has a street address. */
export function LocationSection({ catalog: c }: { catalog: PublicCatalog }) {
  const query = mapQuery(c.business)
  const [loaded, setLoaded] = useState(false)
  // On phones a map inside the page traps the scroll: it only moves after a tap.
  const [interactive, setInteractive] = useState(false)
  if (!query) return null
  const b = c.business
  return (
    <section id="ubicacion" aria-labelledby="location-title" data-track="ubicacion" className="grid scroll-mt-6 gap-6 md:grid-cols-[1.35fr_1fr] md:items-center">
      <div className="relative aspect-[4/3] overflow-hidden rounded-card bg-blush ring-1 ring-nude/60 md:aspect-[5/4]">
        {!loaded && <div className="absolute inset-0 bg-blush motion-safe:animate-pulse" aria-hidden />}
        <iframe
          title={`Mapa: ubicación de ${b.name}`}
          src={mapEmbedUrl(query)}
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
          onLoad={() => setLoaded(true)}
          className="absolute inset-0 size-full border-0"
        />
        {!interactive && (
          <button type="button" onClick={() => setInteractive(true)} className="absolute inset-0 flex items-end justify-center pb-4 md:hidden" aria-label="Activar el mapa para moverlo">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-surface/95 px-3.5 py-2 text-xs font-semibold shadow-sm ring-1 ring-nude/60">
              <Hand className="size-3.5" /> Toca para mover el mapa
            </span>
          </button>
        )}
      </div>
      <div>
        <h2 id="location-title" className="font-display text-4xl font-semibold">
          Cómo llegar
        </h2>
        <p className="mt-4 flex items-start gap-2 text-lg leading-snug font-semibold">
          <MapPin className="mt-1 size-5 shrink-0 text-wine" />
          <span>
            {b.address}
            <span className="block text-base font-normal text-muted">{b.city}</span>
          </span>
        </p>
        {b.directions && <p className="mt-4 rounded-2xl bg-blush/70 px-4 py-3 text-[15px] leading-relaxed">{b.directions}</p>}
        <div className="mt-5 grid grid-cols-2 gap-2">
          <a href={googleDirectionsUrl(b, query)} target="_blank" rel="noopener" onClick={() => track('directions', 'google')} className={cx(linkBase, 'bg-wine text-white hover:bg-wine-dark')}>
            <Navigation className="size-4" /> Google Maps
          </a>
          <a href={wazeUrl(query)} target="_blank" rel="noopener" onClick={() => track('directions', 'waze')} className={cx(linkBase, 'bg-surface text-ink ring-1 ring-nude hover:bg-blush/60')}>
            <Navigation className="size-4" /> Waze
          </a>
        </div>
        <a href={whatsappUrl(b.whatsapp, '¡Hola! Voy en camino a mi cita, ¿me ayudas con la ubicación?')} target="_blank" rel="noopener" onClick={() => track('whatsapp', 'ubicacion')} className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-wine">
          <MessageCircle className="size-4" /> ¿Te perdiste? Escríbeme
        </a>
      </div>
    </section>
  )
}

import type { ReactNode } from 'react'

/**
 * Small public pages (an appointment, payment details) on desktop: studio photo on the left,
 * the content centered on the right. On the phone it renders the content alone, unchanged.
 */
export function DesktopFrame({ children }: { children: ReactNode }) {
  return (
    <div className="lg:grid lg:min-h-dvh lg:grid-cols-[1fr_1fr] xl:grid-cols-[1.15fr_1fr]">
      <aside className="relative hidden lg:block" aria-hidden>
        <div className="sticky top-0 h-dvh">
          <img src="/images/studio-1600.webp" alt="" className="size-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-wine-dark/80 via-wine-dark/10 to-transparent" />
          <p className="absolute bottom-12 left-12 font-display text-6xl leading-none font-semibold text-white">
            Tatiana Arias <span className="block font-medium text-blush italic">Estudio</span>
          </p>
        </div>
      </aside>
      <div className="lg:flex lg:items-center lg:justify-center lg:px-12 lg:py-16">{children}</div>
    </div>
  )
}

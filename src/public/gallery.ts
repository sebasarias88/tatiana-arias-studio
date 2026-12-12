/**
 * Starting gallery: Tatiana's real work, optimized to WebP in /public/images (480 and 960 px wide).
 * When photo uploads (R2) arrive, these move to the database and she manages them from the app.
 */
export interface GalleryPhoto {
  key: string
  alt: string
}

export const gallery: GalleryPhoto[] = [
  { key: 'work-burgundy', alt: 'Uñas almendradas color vino, brillo espejo' },
  { key: 'work-french-gold', alt: 'Francés blanco con glitter dorado y hoja de oro' },
  { key: 'work-pink-flower', alt: 'Rosa con glitter, flor blanca y cristales' },
  { key: 'work-dots-flowers', alt: 'Diseño a mano: puntos y flores color vino' },
  { key: 'work-nude-design', alt: 'Tonos nude y chocolate con línea metálica' },
  { key: 'work-french-hearts', alt: 'Francés vino con corazones y puntos' },
  { key: 'work-pink-pearl', alt: 'Rosa perlado con flores en relieve' },
  { key: 'work-pink-glitter', alt: 'Rosa con brillo y francés suave' },
  { key: 'work-french-gold-leaf', alt: 'Francés con hoja de oro y blanco' },
]

export const photoSrc = (key: string, w: 480 | 960) => `/images/${key}-${w}.webp`
export const photoSrcSet = (key: string) => `${photoSrc(key, 480)} 480w, ${photoSrc(key, 960)} 960w`

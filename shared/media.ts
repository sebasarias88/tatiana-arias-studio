/** Public URL of a stored photo. "static/<name>" are the starter photos bundled in /public/images. */
export function photoUrl(key: string, size: 'thumb' | 'full'): string {
  if (key.startsWith('static/')) return `/images/${key.slice(7)}-${size === 'thumb' ? 480 : 960}.webp`
  return `/media/${key}${size === 'thumb' ? '/t' : ''}`
}

export const photoSrcSet = (key: string) => `${photoUrl(key, 'thumb')} 480w, ${photoUrl(key, 'full')} 960w`

import { photoUrl } from '@shared/media'

/**
 * Shares an image (her QR code) with the phone's share sheet. On iPhone she picks WhatsApp
 * and the client's chat, and the image goes as a real photo with the text.
 * Where sharing files isn't possible (most computers) it opens the public /pagar page instead.
 */
export async function shareImage(key: string, text: string, fileName = 'qr-pago.jpg'): Promise<'shared' | 'fallback' | 'cancelled'> {
  try {
    const res = await fetch(photoUrl(key, 'full'))
    const blob = await res.blob()
    const file = new File([blob], fileName.replace(/\.\w+$/, blob.type === 'image/webp' ? '.webp' : '.jpg'), { type: blob.type })
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], text })
      return 'shared'
    }
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled'
  }
  window.open('/pagar', '_blank', 'noopener')
  return 'fallback'
}

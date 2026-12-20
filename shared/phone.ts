/**
 * Normalizes a phone to digits with country code, as wa.me expects.
 * Colombian mobiles (10 digits starting with 3) get the 57 prefix.
 * Returns null when it cannot be a valid number.
 */
export function normalizePhone(input: string): string | null {
  const digits = input.replace(/\D/g, '')
  if (/^3\d{9}$/.test(digits)) return `57${digits}`
  if (/^573\d{9}$/.test(digits)) return digits
  if (/^\d{8,15}$/.test(digits) && !digits.startsWith('0')) return digits
  return null
}

/**
 * Family members can share one WhatsApp (a girl who uses her mother's number). The first client keeps
 * the plain number; the others are stored as "<number>-2", "<number>-3"… so each stays a separate client.
 * contactPhone() is the real WhatsApp number to write to.
 */
export const contactPhone = (phone: string) => phone.split('-')[0]
export const isSharedPhone = (phone: string) => phone.includes('-')

/** "573212101352" → "321 210 1352" (Colombian) or "+<digits>" otherwise. */
export function formatPhone(phone: string): string {
  phone = contactPhone(phone)
  const m = /^57(3\d{2})(\d{3})(\d{4})$/.exec(phone)
  return m ? `${m[1]} ${m[2]} ${m[3]}` : `+${phone}`
}

/** Lowercase without accents, for searching ("Café" → "cafe"). */
export function searchKey(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
}

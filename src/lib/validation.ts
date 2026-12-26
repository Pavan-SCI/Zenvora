export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/
export const REFERENCE_PATTERN = /^[A-Z0-9-]+$/

export const LIMITS = {
  id: 128,
  slideName: 80,
  slideLocation: 80,
  slideCaption: 120,
  slideAlt: 240,
  imageUrl: 1500,
  position: 40,
  tourName: 140,
  tourShortName: 80,
  tourLocation: 100,
  tourImageLabel: 80,
  tourBadge: 60,
  tourDuration: 60,
  tourDurationNote: 300,
  tourDescription: 400,
  tourIntroduction: 1500,
  tourGetYourGuideUrl: 500,
  galleryMax: 12,
  highlightsMax: 12,
  itineraryMax: 15,
  listMax: 15,
  optionsMax: 50,
  orderMax: 999,
  bookingReference: 24,
  bookingOptionId: 128,
  bookingOptionLabel: 120,
  bookingDate: 20,
  bookingGuestsMin: 1,
  bookingGuestsMax: 8,
  bookingGuestName: 120,
  bookingGuestEmail: 160,
  bookingGuestPhoneMin: 5,
  bookingGuestPhoneMax: 40,
  bookingNotes: 1500,
  bookingAdminNote: 1000,
  profileName: 120,
  profileEmail: 160,
  profilePhoneMax: 40,
  profileCountry: 80,
  profileArea: 100,
  profileHotel: 140,
  profileNotes: 600,
  passwordMin: 6,
  passwordMax: 128,
} as const

export function isValidEmail(value: string): boolean {
  const trimmed = value.trim()
  return Boolean(trimmed && trimmed.length <= LIMITS.profileEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed))
}

export function isValidOptionalHttpsImage(value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed) return true
  return isValidImageSrc(trimmed)
}

export function isValidImageSrc(value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > LIMITS.imageUrl) return false
  if (trimmed.startsWith('https://')) return true
  return trimmed.startsWith('/') && !trimmed.startsWith('//') && trimmed.length <= 500
}

export function isValidHttpsUrl(value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed) return true
  return trimmed.length <= LIMITS.tourGetYourGuideUrl && trimmed.startsWith('https://')
}

export function slugifyId(value: string, fallbackPrefix = 'item'): string {
  const clean = value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
  return clean || `${fallbackPrefix}-${Date.now().toString(36)}`
}

export function generateBookingReference(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const bytes = new Uint8Array(6)
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes)
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256)
    }
  }
  let token = ''
  for (let i = 0; i < bytes.length; i++) {
    token += chars[bytes[i] % chars.length]
  }
  return `ZN-${token}`
}

export function sanitizeLines(value: string, maxItems: number): string[] {
  return value
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean)
    .slice(0, maxItems)
}

export interface SpamGuardDecision {
  allowed: boolean
  retryAfterSec: number
  reason?: string
}

const BOOKING_SPAM_KEY = 'zenvora.booking.submit.history.v1'
export const BOOKING_COOLDOWN_MS = 15_000 // 15 seconds between submissions
export const BOOKING_WINDOW_MS = 5 * 60_000 // 5 minutes
export const BOOKING_MAX_PER_WINDOW = 3

/** Client-side spam guard limiting rapid repeated booking submissions per browser session. */
export class BookingSpamGuard {
  private memory: number[] = []
  private readonly cooldownMs: number
  private readonly windowMs: number
  private readonly maxPerWindow: number
  private readonly useSessionStorage: boolean

  constructor(options?: {
    cooldownMs?: number
    windowMs?: number
    maxPerWindow?: number
    useSessionStorage?: boolean
  }) {
    this.cooldownMs = options?.cooldownMs ?? BOOKING_COOLDOWN_MS
    this.windowMs = options?.windowMs ?? BOOKING_WINDOW_MS
    this.maxPerWindow = options?.maxPerWindow ?? BOOKING_MAX_PER_WINDOW
    this.useSessionStorage = options?.useSessionStorage ?? true
  }

  private readHistory(now: number): number[] {
    let list = this.memory
    if (this.useSessionStorage && typeof window !== 'undefined' && window.sessionStorage) {
      try {
        const raw = window.sessionStorage.getItem(BOOKING_SPAM_KEY)
        if (raw) {
          const parsed = JSON.parse(raw) as unknown
          if (Array.isArray(parsed)) {
            list = parsed.filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
          }
        }
      } catch {
        // Fallback to in-memory history.
      }
    }
    const fresh = list.filter(ts => now - ts < this.windowMs && ts <= now)
    this.memory = fresh
    return fresh
  }

  private writeHistory(list: number[]): void {
    this.memory = list
    if (this.useSessionStorage && typeof window !== 'undefined' && window.sessionStorage) {
      try {
        window.sessionStorage.setItem(BOOKING_SPAM_KEY, JSON.stringify(list))
      } catch {
        // Ignore storage quota errors.
      }
    }
  }

  check(now = Date.now()): SpamGuardDecision {
    const history = this.readHistory(now)
    const last = history[history.length - 1]
    if (last !== undefined && now - last < this.cooldownMs) {
      const retryAfterSec = Math.max(1, Math.ceil((this.cooldownMs - (now - last)) / 1000))
      return {
        allowed: false,
        retryAfterSec,
        reason: `Please wait ${retryAfterSec}s before sending another booking request.`,
      }
    }
    if (history.length >= this.maxPerWindow) {
      const oldest = history[0]
      const retryAfterSec = Math.max(1, Math.ceil((this.windowMs - (now - oldest)) / 1000))
      return {
        allowed: false,
        retryAfterSec,
        reason: `Too many booking requests sent recently. Please wait ${retryAfterSec}s or message us on WhatsApp.`,
      }
    }
    return { allowed: true, retryAfterSec: 0 }
  }

  record(now = Date.now()): void {
    const history = this.readHistory(now)
    history.push(now)
    this.writeHistory(history.slice(-this.maxPerWindow))
  }
}

export const bookingSpamGuard = new BookingSpamGuard()

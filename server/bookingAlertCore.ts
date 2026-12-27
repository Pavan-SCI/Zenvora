export const DEFAULT_BOOKING_ALERT_EMAIL = 'zenvoratourskalutara@gmail.com'
export const BOOKING_NOTIFY_ROUTE = '/api/bookings/notify'

export interface BookingAlertPayload {
  reference: string
  bookingId?: string
  lockId?: string
  tourName: string
  optionLabel: string
  unitPrice: number | null
  date: string
  guests: number
  guestName: string
  guestEmail: string
  guestPhone: string
  notes: string
}

const ALLOWED_KEYS = new Set([
  'reference',
  'bookingId',
  'lockId',
  'tourName',
  'optionLabel',
  'unitPrice',
  'date',
  'guests',
  'guestName',
  'guestEmail',
  'guestPhone',
  'notes',
])

export function escapeHtml(input: string): string {
  return input
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

export function sanitizeHeaderLine(input: string, maxLen = 160): string {
  return input.replace(/[\r\n\0]+/g, ' ').trim().slice(0, maxLen)
}

export function validateBookingAlertPayload(
  raw: Record<string, unknown>
): { ok: true; data: BookingAlertPayload } | { ok: false; error: string } {
  for (const key of Object.keys(raw)) {
    if (!ALLOWED_KEYS.has(key)) {
      return { ok: false, error: `Unexpected field "${key}" in booking notification payload.` }
    }
  }

  if (typeof raw.reference !== 'string' || !/^ZN-[A-Z0-9]{4,16}$/.test(raw.reference.trim())) {
    return { ok: false, error: 'Invalid booking reference.' }
  }
  const reference = raw.reference.trim()

  let bookingId: string | undefined
  if (raw.bookingId !== undefined && raw.bookingId !== null && raw.bookingId !== '') {
    if (typeof raw.bookingId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(raw.bookingId.trim())) {
      return { ok: false, error: 'Invalid booking identifier.' }
    }
    bookingId = raw.bookingId.trim()
  }

  let lockId: string | undefined
  if (raw.lockId !== undefined && raw.lockId !== null && raw.lockId !== '') {
    if (typeof raw.lockId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(raw.lockId.trim())) {
      return { ok: false, error: 'Invalid booking lock identifier.' }
    }
    lockId = raw.lockId.trim()
  }

  if (typeof raw.tourName !== 'string' || !raw.tourName.trim() || raw.tourName.trim().length > 140) {
    return { ok: false, error: 'Invalid tour name.' }
  }
  const tourName = raw.tourName.trim()

  if (typeof raw.optionLabel !== 'string' || !raw.optionLabel.trim() || raw.optionLabel.trim().length > 120) {
    return { ok: false, error: 'Invalid tour option.' }
  }
  const optionLabel = raw.optionLabel.trim()

  let unitPrice: number | null = null
  if (raw.unitPrice !== undefined && raw.unitPrice !== null) {
    if (typeof raw.unitPrice !== 'number' || !Number.isFinite(raw.unitPrice) || raw.unitPrice < 0 || raw.unitPrice > 100_000) {
      return { ok: false, error: 'Invalid unit price.' }
    }
    unitPrice = raw.unitPrice
  }

  const date = typeof raw.date === 'string' ? raw.date.trim().slice(0, 20) : ''
  if (raw.date !== undefined && typeof raw.date !== 'string') {
    return { ok: false, error: 'Invalid date.' }
  }

  if (typeof raw.guests !== 'number' || !Number.isFinite(raw.guests) || raw.guests < 1 || raw.guests > 8) {
    return { ok: false, error: 'Invalid guest count.' }
  }
  const guests = Math.round(raw.guests)

  if (typeof raw.guestName !== 'string' || !raw.guestName.trim() || raw.guestName.trim().length > 120) {
    return { ok: false, error: 'Invalid guest name.' }
  }
  const guestName = raw.guestName.trim()

  if (typeof raw.guestPhone !== 'string' || raw.guestPhone.trim().length < 5 || raw.guestPhone.trim().length > 40) {
    return { ok: false, error: 'Invalid guest phone number.' }
  }
  const guestPhone = raw.guestPhone.trim()

  let guestEmail = ''
  if (raw.guestEmail !== undefined) {
    if (typeof raw.guestEmail !== 'string' || raw.guestEmail.trim().length > 160) {
      return { ok: false, error: 'Invalid guest email.' }
    }
    guestEmail = raw.guestEmail.trim()
    if (guestEmail && !/^[^\s@\r\n]+@[^\s@\r\n]+\.[^\s@\r\n]+$/.test(guestEmail)) {
      return { ok: false, error: 'Invalid guest email format.' }
    }
  }

  if (raw.notes !== undefined && typeof raw.notes !== 'string') {
    return { ok: false, error: 'Invalid booking notes.' }
  }
  const notes = typeof raw.notes === 'string' ? raw.notes.trim().slice(0, 1500) : ''

  return {
    ok: true,
    data: {
      reference,
      bookingId,
      lockId,
      tourName,
      optionLabel,
      unitPrice,
      date,
      guests,
      guestName,
      guestEmail,
      guestPhone,
      notes,
    },
  }
}

/**
 * Bounded deduplication tracker so each booking reference can trigger at most one email alert.
 */
export class BookingAlertDedup {
  private readonly seen = new Map<string, number>()
  private readonly ttlMs: number
  private readonly maxEntries: number

  constructor(ttlMs = 24 * 60 * 60 * 1000, maxEntries = 2000) {
    this.ttlMs = ttlMs
    this.maxEntries = maxEntries
  }

  private prune(now: number) {
    for (const [ref, expiresAt] of this.seen.entries()) {
      if (now >= expiresAt) this.seen.delete(ref)
    }
    while (this.seen.size > this.maxEntries) {
      const oldest = this.seen.keys().next().value
      if (oldest === undefined) break
      this.seen.delete(oldest)
    }
  }

  tryClaim(reference: string, now = Date.now()): boolean {
    this.prune(now)
    const existing = this.seen.get(reference)
    if (existing !== undefined && now < existing) {
      return false
    }
    this.seen.set(reference, now + this.ttlMs)
    return true
  }

  release(reference: string): void {
    this.seen.delete(reference)
  }
}

export interface BookingLockVerificationResult {
  ok: boolean
  status?: number
  errorCode?: string
  error?: string
  mode: 'verified' | 'rules_unavailable' | 'rejected' | 'network_fallback'
}

export const BOOKING_LOCK_MAX_AGE_MS = 15 * 60 * 1000

interface FirestoreLockDoc {
  createTime?: string
  fields?: {
    bookingId?: { stringValue?: string }
  }
}

/**
 * Verifies against Firestore's non-PII `/bookingLocks/{lockId}` document that
 * a `/api/bookings/notify` call corresponds to an actual newly created booking.
 * Gracefully allows fallback if external Firestore rules haven't deployed `/bookingLocks` yet (403).
 */
export async function verifyBookingLockInFirestore(params: {
  bookingId?: string
  lockId?: string
  projectId: string
  fetchImpl?: typeof fetch
  probeTimeoutMs?: number
  now?: number
}): Promise<BookingLockVerificationResult> {
  const fetchFn = params.fetchImpl ?? fetch
  const projectId = params.projectId.trim()
  if (!projectId) {
    return { ok: true, mode: 'rules_unavailable' }
  }
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/bookingLocks`
  const timeoutMs = params.probeTimeoutMs ?? 3500

  try {
    if (params.lockId && params.bookingId) {
      const res = await fetchFn(`${baseUrl}/${encodeURIComponent(params.lockId)}`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(timeoutMs),
      })
      if (res.status === 404) {
        return {
          ok: false,
          status: 403,
          errorCode: 'BOOKING_NOT_FOUND',
          error: 'Booking confirmation record could not be verified.',
          mode: 'rejected',
        }
      }
      if (res.status === 403) {
        return { ok: true, mode: 'rules_unavailable' }
      }
      if (res.ok) {
        const doc = (await res.json().catch(() => null)) as FirestoreLockDoc | null
        const storedBookingId = doc?.fields?.bookingId?.stringValue
        if (storedBookingId && storedBookingId !== params.bookingId) {
          return {
            ok: false,
            status: 403,
            errorCode: 'BOOKING_MISMATCH',
            error: 'Booking verification mismatch.',
            mode: 'rejected',
          }
        }
        const createdAtMs = doc?.createTime ? Date.parse(doc.createTime) : NaN
        const nowMs = params.now ?? Date.now()
        if (Number.isFinite(createdAtMs) && nowMs - createdAtMs > BOOKING_LOCK_MAX_AGE_MS) {
          return {
            ok: false,
            status: 403,
            errorCode: 'BOOKING_ALERT_EXPIRED',
            error: 'Booking notification window expired.',
            mode: 'rejected',
          }
        }
        return { ok: true, mode: 'verified' }
      }
      return { ok: true, mode: 'network_fallback' }
    }

    // No complete lock pair provided: probe whether `/bookingLocks` read rules are deployed.
    const probeRes = await fetchFn(`${baseUrl}/__zenvora_rule_probe__`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (probeRes.status === 404) {
      return {
        ok: false,
        status: 403,
        errorCode: 'BOOKING_VERIFICATION_REQUIRED',
        error: 'Booking verification token is required.',
        mode: 'rejected',
      }
    }
    return { ok: true, mode: 'rules_unavailable' }
  } catch {
    // Non-blocking fallback when upstream Firestore REST is temporarily unreachable.
    return { ok: true, mode: 'network_fallback' }
  }
}

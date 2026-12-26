import { LIMITS } from './validation'
import type { BookingRecord, BookingStatus } from '../types'

const LOCAL_LOCKS_KEY = 'zenvora.active.booking.locks.v1'

export function normalizeBookingEmail(email: string): string {
  return email.trim().toLowerCase().slice(0, LIMITS.bookingGuestEmail)
}

export function isBookingStatusActive(status: BookingStatus): boolean {
  return status === 'pending' || status === 'confirmed'
}

function toHex(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  let hex = ''
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0')
  }
  return hex
}

function fallbackHashHex(input: string): string {
  let h1 = 0x811c9dc5
  let h2 = 0x9e3779b9
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i)
    h1 = Math.imul(h1 ^ code, 0x01000193) >>> 0
    h2 = Math.imul(h2 ^ (code + i), 0x85ebca6b) >>> 0
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`
}

/**
 * Computes a deterministic, non-PII Firestore document ID from (email, tourId)
 * matching ^[a-zA-Z0-9_-]+$ so no raw email address is stored in public lock docs.
 */
export async function computeBookingLockId(
  email: string,
  tourId: string
): Promise<string | null> {
  const cleanEmail = normalizeBookingEmail(email)
  const cleanTourId = tourId.trim().slice(0, LIMITS.id)
  if (!cleanEmail || !cleanTourId) return null

  const payload = `${cleanEmail}::${cleanTourId}`
  if (typeof globalThis.crypto?.subtle?.digest === 'function') {
    const encoded = new TextEncoder().encode(payload)
    const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded)
    return `blk_${toHex(digest).slice(0, 40)}`
  }
  return `blk_${fallbackHashHex(payload)}`
}

export function findBlockingUserBooking(
  bookings: readonly BookingRecord[],
  tourId: string,
  email?: string
): BookingRecord | null {
  const cleanTourId = tourId.trim()
  const cleanEmail = email ? normalizeBookingEmail(email) : ''
  if (!cleanTourId) return null

  for (const item of bookings) {
    if (item.tourId !== cleanTourId) continue
    if (!isBookingStatusActive(item.status)) continue
    if (!cleanEmail) return item
    const itemEmail = normalizeBookingEmail(item.guestEmail)
    if (!itemEmail || itemEmail === cleanEmail) {
      return item
    }
  }
  return null
}

export function formatDuplicateBookingMessage(
  tourLabel: string,
  email: string,
  existingRef?: string
): string {
  const cleanTour = tourLabel.trim() || 'this tour'
  const cleanEmail = email.trim()
  const refPart = existingRef ? ` (Ref: ${existingRef})` : ''
  return `You already have an active booking${refPart} for ${cleanTour} using ${cleanEmail}. You can book this tour again once your earlier booking is marked completed or cancelled.`
}

interface LocalLockRecord {
  lockId: string
  reference: string
  tourName: string
  updatedAtMs: number
}

function readLocalLocks(): Record<string, LocalLockRecord> {
  if (typeof window === 'undefined' || !window.localStorage) return {}
  try {
    const raw = window.localStorage.getItem(LOCAL_LOCKS_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    return parsed as Record<string, LocalLockRecord>
  } catch {
    return {}
  }
}

function writeLocalLocks(map: Record<string, LocalLockRecord>): void {
  if (typeof window === 'undefined' || !window.localStorage) return
  try {
    window.localStorage.setItem(LOCAL_LOCKS_KEY, JSON.stringify(map))
  } catch {
    // Ignore quota errors
  }
}

export function getLocalBookingLock(lockId: string | null): LocalLockRecord | null {
  if (!lockId) return null
  const all = readLocalLocks()
  return all[lockId] ?? null
}

export function recordLocalBookingLock(
  lockId: string | null,
  reference: string,
  tourName: string
): void {
  if (!lockId) return
  const all = readLocalLocks()
  all[lockId] = {
    lockId,
    reference,
    tourName,
    updatedAtMs: Date.now(),
  }
  writeLocalLocks(all)
}

export function releaseLocalBookingLock(lockId: string | null): void {
  if (!lockId) return
  const all = readLocalLocks()
  if (lockId in all) {
    delete all[lockId]
    writeLocalLocks(all)
  }
}

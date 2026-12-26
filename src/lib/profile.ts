import type { BookingDetails, BookingStatus, ContactPreference, TravelStyle, UserProfile } from '../types'
import { PICKUP_AREAS, PICKUP_FLEXIBLE_OPTION } from './pickupLocations'
import { clampGuestCount } from './pricing'

export { PICKUP_AREAS, PICKUP_FLEXIBLE_OPTION }

export const TRAVEL_STYLES: readonly TravelStyle[] = [
  'Relaxed',
  'Balanced',
  'Adventure',
  'Culture & heritage',
  'Family',
] as const

export const CONTACT_PREFERENCES: readonly { value: ContactPreference; label: string; hint: string }[] = [
  { value: 'whatsapp', label: 'WhatsApp', hint: 'Fastest replies with live pickup updates' },
  { value: 'email', label: 'Email', hint: 'Detailed itineraries & written confirmations' },
  { value: 'phone', label: 'Phone call', hint: 'Speak directly with our local coordinator' },
] as const

export const BOOKING_STATUS_META: Record<
  BookingStatus,
  { label: string; shortLabel: string; description: string; tone: 'pending' | 'confirmed' | 'completed' | 'cancelled' }
> = {
  pending: {
    label: 'Pending confirmation',
    shortLabel: 'Pending',
    description: 'We received your request and are checking availability & timing.',
    tone: 'pending',
  },
  confirmed: {
    label: 'Confirmed',
    shortLabel: 'Confirmed',
    description: 'Your private tour is reserved! Check any message from our team below.',
    tone: 'confirmed',
  },
  completed: {
    label: 'Completed',
    shortLabel: 'Completed',
    description: 'Thank you for exploring Sri Lanka with Zenvora.',
    tone: 'completed',
  },
  cancelled: {
    label: 'Cancelled',
    shortLabel: 'Cancelled',
    description: 'This booking request was cancelled. Feel free to plan a new date anytime.',
    tone: 'cancelled',
  },
}

export function createDefaultUserProfile(input: {
  uid: string
  email?: string | null
  displayName?: string | null
  photoURL?: string | null
}): UserProfile {
  const now = Date.now()
  return {
    uid: input.uid,
    email: (input.email ?? '').trim(),
    fullName: (input.displayName ?? '').trim(),
    phone: '',
    photoUrl: (input.photoURL ?? '').trim(),
    country: '',
    preferredPickupArea: '',
    defaultHotel: '',
    defaultGuests: 2,
    travelStyle: 'Balanced',
    dietaryNotes: '',
    accessibilityNotes: '',
    preferredContact: 'whatsapp',
    notifyBookingUpdates: true,
    notifyOffers: false,
    createdAtMs: now,
    updatedAtMs: now,
  }
}

export function buildAutoFillNotes(profile: Partial<UserProfile>): string {
  const parts: string[] = []
  if (profile.defaultHotel?.trim()) {
    parts.push(`Hotel: ${profile.defaultHotel.trim()}`)
  } else if (profile.preferredPickupArea?.trim() && profile.preferredPickupArea !== 'Flexible / Not sure yet') {
    parts.push(`Preferred pickup: ${profile.preferredPickupArea.trim()}`)
  }
  if (profile.dietaryNotes?.trim()) {
    parts.push(`Dietary: ${profile.dietaryNotes.trim()}`)
  }
  if (profile.accessibilityNotes?.trim()) {
    parts.push(`Accessibility: ${profile.accessibilityNotes.trim()}`)
  }
  return parts.join(' · ')
}

export function applyProfileAutoFill(
  current: BookingDetails,
  profile: UserProfile | null,
  fallbackAuth?: { displayName?: string | null; email?: string | null }
): Partial<BookingDetails> {
  const patch: Partial<BookingDetails> = {}
  const name = (profile?.fullName || fallbackAuth?.displayName || '').trim()
  const email = (profile?.email || fallbackAuth?.email || '').trim()
  const phone = (profile?.phone || '').trim()
  const suggestedNotes = profile ? buildAutoFillNotes(profile) : ''

  if (!current.name.trim() && name) patch.name = name
  if (!current.email.trim() && email) patch.email = email
  if (!current.phone.trim() && phone) patch.phone = phone
  if (!current.notes.trim() && suggestedNotes) patch.notes = suggestedNotes
  if (profile?.defaultGuests && profile.defaultGuests >= 1 && current.guests === 2 && profile.defaultGuests !== 2) {
    patch.guests = clampGuestCount(profile.defaultGuests, 1, 8)
  }
  return patch
}

export function getDisplayInitials(name?: string | null, email?: string | null): string {
  const source = (name || email || 'Z').trim()
  const parts = source.split(/\s+/).filter(Boolean)
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
  }
  return source.slice(0, 2).toUpperCase()
}

export function getFirstName(name?: string | null, email?: string | null): string {
  const clean = (name ?? '').trim()
  if (clean) return clean.split(/\s+/)[0].slice(0, 18)
  const local = (email ?? '').split('@')[0]?.trim()
  return local ? local.slice(0, 16) : 'Account'
}

export function formatBookingDate(dateStr: string): string {
  if (!dateStr) return 'Flexible date'
  const parsed = new Date(`${dateStr}T00:00:00`)
  if (Number.isNaN(parsed.getTime())) return dateStr
  return parsed.toLocaleDateString('en-US', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export function formatTimestamp(ms: number): string {
  if (!ms) return ''
  return new Date(ms).toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

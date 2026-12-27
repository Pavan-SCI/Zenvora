import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore'
import { auth, db, handleFirestoreError, OperationType } from './firebase'
import { defaultHeroSlides, defaultTours } from './defaults'
import {
  bookingSpamGuard,
  generateBookingReference,
  isValidEmail,
  isValidHttpsUrl,
  isValidImageSrc,
  LIMITS,
  slugifyId,
} from './validation'
import {
  computeBookingLockId,
  findBlockingUserBooking,
  formatDuplicateBookingMessage,
  getLocalBookingLock,
  isBookingStatusActive,
  normalizeBookingEmail,
  recordLocalBookingLock,
  releaseLocalBookingLock,
} from './bookingLocks'
import { notifyBookingAlert } from './bookingAlertClient'
import { createDefaultUserProfile } from './profile'
import type {
  BookingRecord,
  BookingStatus,
  ContactPreference,
  HeroSlide,
  Tour,
  TourOption,
  TravelStyle,
  UserProfile,
} from '../types'

function assertCurrentUser(uid: string): void {
  const cleanUid = uid.trim()
  if (!cleanUid || !auth.currentUser || auth.currentUser.uid !== cleanUid) {
    throw new Error('Unauthorized access: you can only view or modify your own account data.')
  }
}

function toMs(value: unknown): number {
  if (value instanceof Timestamp) return value.toMillis()
  if (typeof value === 'number') return value
  return Date.now()
}

function mapHeroSlide(id: string, data: Record<string, unknown>): HeroSlide {
  const rawImageUrl = String(data.imageUrl ?? '').trim()
  return {
    id,
    name: String(data.name ?? ''),
    location: String(data.location ?? ''),
    caption: String(data.caption ?? ''),
    alt: String(data.alt ?? ''),
    imageUrl: isValidImageSrc(rawImageUrl) ? rawImageUrl : '',
    position: String(data.position ?? '50% 50%'),
    order: typeof data.order === 'number' ? data.order : 0,
    active: Boolean(data.active),
  }
}

function mapTour(id: string, data: Record<string, unknown>): Tour {
  const rawImage = String(data.image ?? '').trim()
  const rawGallery = Array.isArray(data.gallery) ? (data.gallery as Tour['gallery']) : []
  const rawGyg = typeof data.getYourGuideUrl === 'string' ? data.getYourGuideUrl.trim() : ''
  return {
    id,
    name: String(data.name ?? ''),
    shortName: String(data.shortName ?? ''),
    category: (data.category as Tour['category']) ?? 'Culture & heritage',
    location: String(data.location ?? ''),
    image: isValidImageSrc(rawImage) ? rawImage : '',
    imageAlt: String(data.imageAlt ?? ''),
    imageLabel: data.imageLabel ? String(data.imageLabel) : undefined,
    imagePosition: data.imagePosition ? String(data.imagePosition) : '50% 50%',
    gallery: rawGallery.filter(item => item && typeof item.src === 'string' && isValidImageSrc(item.src)),
    badge: String(data.badge ?? ''),
    duration: String(data.duration ?? ''),
    durationNote: String(data.durationNote ?? ''),
    description: String(data.description ?? ''),
    introduction: String(data.introduction ?? ''),
    highlights: Array.isArray(data.highlights) ? (data.highlights as string[]) : [],
    itinerary: Array.isArray(data.itinerary) ? (data.itinerary as Tour['itinerary']) : [],
    inclusions: Array.isArray(data.inclusions) ? (data.inclusions as string[]) : [],
    exclusions: Array.isArray(data.exclusions) ? (data.exclusions as string[]) : [],
    beforeYouGo: Array.isArray(data.beforeYouGo) ? (data.beforeYouGo as string[]) : [],
    options: Array.isArray(data.options) ? (data.options as TourOption[]) : [],
    getYourGuideUrl: rawGyg && isValidHttpsUrl(rawGyg) ? rawGyg : undefined,
    minGuests: typeof data.minGuests === 'number' ? data.minGuests : undefined,
    maxGuests: typeof data.maxGuests === 'number' ? data.maxGuests : undefined,
    order: typeof data.order === 'number' ? data.order : 0,
    active: Boolean(data.active),
  }
}

function mapBooking(id: string, data: Record<string, unknown>): BookingRecord {
  return {
    id,
    reference: String(data.reference ?? id),
    userId: typeof data.userId === 'string' && data.userId ? data.userId : undefined,
    tourId: String(data.tourId ?? ''),
    tourName: String(data.tourName ?? ''),
    optionId: String(data.optionId ?? ''),
    optionLabel: String(data.optionLabel ?? ''),
    unitPrice: typeof data.unitPrice === 'number' ? data.unitPrice : null,
    date: String(data.date ?? ''),
    guests: typeof data.guests === 'number' ? data.guests : 1,
    guestName: String(data.guestName ?? ''),
    guestEmail: String(data.guestEmail ?? ''),
    guestPhone: String(data.guestPhone ?? ''),
    notes: String(data.notes ?? ''),
    status: (data.status as BookingStatus) ?? 'pending',
    adminNote: data.adminNote ? String(data.adminNote) : '',
    createdAtMs: toMs(data.createdAt),
    updatedAtMs: toMs(data.updatedAt),
  }
}

const VALID_TRAVEL_STYLES: readonly TravelStyle[] = [
  'Relaxed',
  'Balanced',
  'Adventure',
  'Culture & heritage',
  'Family',
]

const VALID_CONTACTS: readonly ContactPreference[] = ['whatsapp', 'email', 'phone']

function mapUserProfile(uid: string, data: Record<string, unknown>): UserProfile {
  const travelStyle = VALID_TRAVEL_STYLES.includes(data.travelStyle as TravelStyle)
    ? (data.travelStyle as TravelStyle)
    : 'Balanced'
  const preferredContact = VALID_CONTACTS.includes(data.preferredContact as ContactPreference)
    ? (data.preferredContact as ContactPreference)
    : 'whatsapp'
  const rawGuests = typeof data.defaultGuests === 'number' ? Math.round(data.defaultGuests) : 2
  return {
    uid,
    email: String(data.email ?? ''),
    fullName: String(data.fullName ?? ''),
    phone: String(data.phone ?? ''),
    photoUrl: typeof data.photoUrl === 'string' && isValidImageSrc(data.photoUrl) ? data.photoUrl : '',
    country: String(data.country ?? ''),
    preferredPickupArea: String(data.preferredPickupArea ?? ''),
    defaultHotel: String(data.defaultHotel ?? ''),
    defaultGuests: Math.max(LIMITS.bookingGuestsMin, Math.min(LIMITS.bookingGuestsMax, rawGuests)),
    travelStyle,
    dietaryNotes: String(data.dietaryNotes ?? ''),
    accessibilityNotes: String(data.accessibilityNotes ?? ''),
    preferredContact,
    notifyBookingUpdates: data.notifyBookingUpdates !== false,
    notifyOffers: Boolean(data.notifyOffers),
    createdAtMs: toMs(data.createdAt),
    updatedAtMs: toMs(data.updatedAt),
  }
}

// Public read: active hero slides only (matches Firestore rule).
export async function fetchActiveHeroSlides(): Promise<HeroSlide[] | null> {
  const path = 'heroSlides'
  try {
    const q = query(collection(db, path), where('active', '==', true), limit(20))
    const snap = await getDocs(q)
    if (snap.empty) return null
    return snap.docs
      .map(d => mapHeroSlide(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => a.order - b.order)
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path)
  }
}

// Public read: active tours only (matches Firestore rule).
export async function fetchActiveTours(): Promise<Tour[] | null> {
  const path = 'tours'
  try {
    const q = query(collection(db, path), where('active', '==', true), limit(50))
    const snap = await getDocs(q)
    if (snap.empty) return null
    return snap.docs
      .map(d => mapTour(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path)
  }
}

// Admin read: all hero slides (including inactive).
export async function fetchAllHeroSlidesAdmin(): Promise<HeroSlide[]> {
  const path = 'heroSlides'
  try {
    const q = query(collection(db, path), limit(50))
    const snap = await getDocs(q)
    return snap.docs
      .map(d => mapHeroSlide(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => a.order - b.order)
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path)
  }
}

// Admin read: all tours (including inactive).
export async function fetchAllToursAdmin(): Promise<Tour[]> {
  const path = 'tours'
  try {
    const q = query(collection(db, path), limit(50))
    const snap = await getDocs(q)
    return snap.docs
      .map(d => mapTour(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path)
  }
}

// Admin read: customer bookings (contains PII, protected by rules).
export async function fetchBookingsAdmin(): Promise<BookingRecord[]> {
  const path = 'bookings'
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(100))
    const snap = await getDocs(q)
    return snap.docs.map(d => mapBooking(d.id, d.data() as Record<string, unknown>))
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path)
  }
}

// Explicit one-click Admin seeding of initial slides & tours (runs once when empty).
export async function seedDefaultContent(): Promise<{ slidesSeeded: number; toursSeeded: number }> {
  const batch = writeBatch(db)
  let slidesSeeded = 0
  let toursSeeded = 0

  try {
    const existingSlides = await getDocs(query(collection(db, 'heroSlides'), limit(1)))
    if (existingSlides.empty) {
      for (const slide of defaultHeroSlides) {
        const ref = doc(db, 'heroSlides', slide.id)
        batch.set(ref, {
          name: slide.name.slice(0, LIMITS.slideName),
          location: slide.location.slice(0, LIMITS.slideLocation),
          caption: slide.caption.slice(0, LIMITS.slideCaption),
          alt: slide.alt.slice(0, LIMITS.slideAlt),
          imageUrl: slide.imageUrl.slice(0, LIMITS.imageUrl),
          position: slide.position.slice(0, LIMITS.position),
          order: slide.order,
          active: slide.active,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
        slidesSeeded++
      }
    }

    const existingTours = await getDocs(query(collection(db, 'tours'), limit(1)))
    if (existingTours.empty) {
      for (const tour of defaultTours) {
        const ref = doc(db, 'tours', tour.id)
        batch.set(ref, buildTourCreatePayload(tour))
        toursSeeded++
      }
    }

    if (slidesSeeded > 0 || toursSeeded > 0) {
      await batch.commit()
    }
    return { slidesSeeded, toursSeeded }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seed')
  }
}

// Admin: Create or update a hero slide.
export async function saveHeroSlide(
  slide: Omit<HeroSlide, 'id'> & { id?: string },
  isNew: boolean
): Promise<string> {
  if (!isValidImageSrc(slide.imageUrl)) {
    throw new Error('Upload a photo to Cloudinary or enter a valid HTTPS image URL.')
  }
  const id = isNew ? slugifyId(slide.id || slide.name, 'slide') : slide.id!
  const path = `heroSlides/${id}`
  const base = {
    name: slide.name.trim().slice(0, LIMITS.slideName),
    location: slide.location.trim().slice(0, LIMITS.slideLocation),
    caption: slide.caption.trim().slice(0, LIMITS.slideCaption),
    alt: slide.alt.trim().slice(0, LIMITS.slideAlt),
    imageUrl: slide.imageUrl.trim().slice(0, LIMITS.imageUrl),
    position: (slide.position.trim() || '50% 50%').slice(0, LIMITS.position),
    order: Math.max(0, Math.min(LIMITS.orderMax, Math.round(slide.order))),
    active: Boolean(slide.active),
  }

  try {
    if (isNew) {
      await setDoc(doc(db, 'heroSlides', id), {
        ...base,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    } else {
      await updateDoc(doc(db, 'heroSlides', id), {
        ...base,
        updatedAt: serverTimestamp(),
      })
    }
    return id
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path)
  }
}

export async function deleteHeroSlide(id: string): Promise<void> {
  const path = `heroSlides/${id}`
  try {
    await deleteDoc(doc(db, 'heroSlides', id))
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path)
  }
}

function buildTourMutablePayload(tour: Omit<Tour, 'id'>) {
  if (!isValidImageSrc(tour.image)) {
    throw new Error('Upload a cover photo to Cloudinary or enter a valid HTTPS image URL.')
  }
  if (tour.getYourGuideUrl && !isValidHttpsUrl(tour.getYourGuideUrl)) {
    throw new Error('GetYourGuide URL must start with https://')
  }
  if (!tour.options.length) {
    throw new Error('Add at least one pricing or pickup option.')
  }

  const sanitizedGallery = tour.gallery
    .filter(item => isValidImageSrc(item.src))
    .slice(0, LIMITS.galleryMax)
    .map(item => ({
      src: item.src.trim().slice(0, LIMITS.imageUrl),
      alt: (item.alt.trim() || tour.imageAlt.trim()).slice(0, LIMITS.slideAlt),
      caption: (item.caption.trim() || tour.shortName.trim()).slice(0, LIMITS.slideCaption),
    }))

  const usedOptionIds = new Set<string>()
  const sanitizedOptions = tour.options.slice(0, LIMITS.optionsMax).map((opt, idx) => {
    const cleanLabel = opt.label.trim().slice(0, 120) || `Pickup ${idx + 1}`
    const baseId = slugifyId(opt.id || cleanLabel, `opt-${idx + 1}`)
    let uniqueId = baseId
    let suffix = 2
    while (usedOptionIds.has(uniqueId)) {
      uniqueId = `${baseId.slice(0, 54)}-${suffix++}`
    }
    usedOptionIds.add(uniqueId)
    const cleanOpt: TourOption = {
      id: uniqueId,
      label: cleanLabel,
      price: typeof opt.price === 'number' && !Number.isNaN(opt.price) ? Math.max(0, opt.price) : null,
      priceUnit: opt.priceUnit === 'starting rate' ? 'starting rate' : 'person',
      description: opt.description.trim().slice(0, 400),
      pickup: (opt.pickup.trim() || cleanLabel).slice(0, 160),
      minGuests: Math.max(LIMITS.bookingGuestsMin, Math.min(LIMITS.bookingGuestsMax, Math.round(opt.minGuests || 1))),
    }
    if (opt.extraInclusions?.length) cleanOpt.extraInclusions = opt.extraInclusions
    if (opt.exclusions?.length) cleanOpt.exclusions = opt.exclusions
    return cleanOpt
  })

  const tourMinGuests = Math.max(
    LIMITS.bookingGuestsMin,
    Math.min(LIMITS.bookingGuestsMax, Math.round(tour.minGuests ?? tour.options[0]?.minGuests ?? 1))
  )
  const tourMaxGuests = Math.max(
    tourMinGuests,
    Math.min(LIMITS.bookingGuestsMax, Math.round(tour.maxGuests ?? LIMITS.bookingGuestsMax))
  )

  const payload: Record<string, unknown> = {
    name: tour.name.trim().slice(0, LIMITS.tourName),
    shortName: tour.shortName.trim().slice(0, LIMITS.tourShortName),
    category: tour.category,
    location: tour.location.trim().slice(0, LIMITS.tourLocation),
    imageLabel: (tour.imageLabel?.trim() || tour.location.trim()).slice(0, LIMITS.tourImageLabel),
    image: tour.image.trim().slice(0, LIMITS.imageUrl),
    imageAlt: tour.imageAlt.trim().slice(0, LIMITS.slideAlt),
    imagePosition: (tour.imagePosition?.trim() || '50% 50%').slice(0, LIMITS.position),
    gallery: sanitizedGallery,
    badge: tour.badge.trim().slice(0, LIMITS.tourBadge),
    duration: tour.duration.trim().slice(0, LIMITS.tourDuration),
    durationNote: tour.durationNote.trim().slice(0, LIMITS.tourDurationNote),
    description: tour.description.trim().slice(0, LIMITS.tourDescription),
    introduction: tour.introduction.trim().slice(0, LIMITS.tourIntroduction),
    highlights: tour.highlights.slice(0, LIMITS.highlightsMax),
    itinerary: tour.itinerary.slice(0, LIMITS.itineraryMax).map(stop => {
      const item: { title: string; description: string; optional?: boolean } = {
        title: stop.title.trim().slice(0, 140),
        description: stop.description.trim().slice(0, 600),
      }
      if (stop.optional) item.optional = true
      return item
    }),
    inclusions: tour.inclusions.slice(0, LIMITS.listMax),
    exclusions: tour.exclusions.slice(0, LIMITS.listMax),
    beforeYouGo: tour.beforeYouGo.slice(0, LIMITS.listMax),
    options: sanitizedOptions,
    minGuests: tourMinGuests,
    maxGuests: tourMaxGuests,
    order: Math.max(0, Math.min(LIMITS.orderMax, Math.round(tour.order ?? 0))),
    active: Boolean(tour.active ?? true),
  }

  if (tour.getYourGuideUrl?.trim()) {
    payload.getYourGuideUrl = tour.getYourGuideUrl.trim().slice(0, LIMITS.tourGetYourGuideUrl)
  } else {
    payload.getYourGuideUrl = ''
  }

  return payload
}

function buildTourCreatePayload(tour: Tour) {
  return {
    ...buildTourMutablePayload(tour),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }
}

export async function saveTour(
  tour: Omit<Tour, 'id'> & { id?: string },
  isNew: boolean
): Promise<string> {
  const id = isNew ? slugifyId(tour.id || tour.shortName || tour.name, 'tour') : tour.id!
  const path = `tours/${id}`
  const mutable = buildTourMutablePayload(tour)

  try {
    if (isNew) {
      await setDoc(doc(db, 'tours', id), {
        ...mutable,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    } else {
      await updateDoc(doc(db, 'tours', id), {
        ...mutable,
        updatedAt: serverTimestamp(),
      })
    }
    return id
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path)
  }
}

export async function deleteTour(id: string): Promise<void> {
  const path = `tours/${id}`
  try {
    await deleteDoc(doc(db, 'tours', id))
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path)
  }
}

export interface ActiveBookingLockCheck {
  locked: boolean
  lockId: string | null
  rulesAvailable: boolean
  existingRef?: string
  message?: string
}

function isPermissionDeniedError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const code = 'code' in error ? String((error as { code?: unknown }).code ?? '') : ''
  const msg = 'message' in error ? String((error as { message?: unknown }).message ?? '') : ''
  return code === 'permission-denied' || msg.toLowerCase().includes('missing or insufficient permissions')
}

export async function checkActiveTourBookingLock(input: {
  tourId: string
  tourLabel?: string
  email: string
  userId?: string | null
}): Promise<ActiveBookingLockCheck> {
  const cleanEmail = normalizeBookingEmail(input.email)
  const cleanTourId = input.tourId.trim().slice(0, LIMITS.id)
  if (!cleanEmail || !isValidEmail(cleanEmail) || !cleanTourId) {
    return { locked: false, lockId: null, rulesAvailable: true }
  }

  const lockId = await computeBookingLockId(cleanEmail, cleanTourId)
  const tourLabel = input.tourLabel?.trim() || 'this tour'
  let rulesAvailable = true

  if (lockId) {
    try {
      const lockSnap = await getDoc(doc(db, 'bookingLocks', lockId))
      if (lockSnap.exists()) {
        return {
          locked: true,
          lockId,
          rulesAvailable: true,
          message: formatDuplicateBookingMessage(tourLabel, cleanEmail),
        }
      }
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        rulesAvailable = false
      }
    }
  }

  // Also check signed-in customer's own booking history (covers legacy bookings created before lock docs).
  if (input.userId && auth.currentUser?.uid === input.userId.trim()) {
    try {
      const existingBookings = await fetchUserBookings(input.userId.trim())
      const blocking = findBlockingUserBooking(existingBookings, cleanTourId, cleanEmail)
      if (blocking) {
        return {
          locked: true,
          lockId,
          rulesAvailable,
          existingRef: blocking.reference,
          message: formatDuplicateBookingMessage(tourLabel, cleanEmail, blocking.reference),
        }
      }
    } catch {
      // Fall through to local lock check below if profile query failed
    }
  }

  // Fallback check within same browser when /bookingLocks rules aren't deployed yet on external Firebase console.
  if (!rulesAvailable && lockId) {
    const localLock = getLocalBookingLock(lockId)
    if (localLock) {
      return {
        locked: true,
        lockId,
        rulesAvailable: false,
        existingRef: localLock.reference,
        message: formatDuplicateBookingMessage(tourLabel, cleanEmail, localLock.reference),
      }
    }
  }

  return { locked: false, lockId, rulesAvailable }
}

// Public booking submission (validates & creates with status === 'pending').
// Enforces one active (pending/confirmed) booking per (email, tourId) until marked completed/cancelled.
export async function submitBooking(input: {
  tour: Tour
  option: TourOption
  date: string
  guests: number
  guestName: string
  guestEmail: string
  guestPhone: string
  notes: string
  userId?: string | null
}): Promise<{ id: string; reference: string }> {
  const currentUser = auth.currentUser
  if (!currentUser) {
    throw new Error('Please sign in to place a booking.')
  }
  if (input.userId && input.userId.trim() && input.userId.trim() !== currentUser.uid) {
    throw new Error('Booking account mismatch. Please refresh and try again.')
  }

  const guestName = input.guestName.trim().slice(0, LIMITS.bookingGuestName)
  const rawEmail = input.guestEmail.trim() || currentUser.email?.trim() || ''
  const guestEmail = normalizeBookingEmail(rawEmail)
  const guestPhone = input.guestPhone.trim().slice(0, LIMITS.bookingGuestPhoneMax)
  const notes = input.notes.trim().slice(0, LIMITS.bookingNotes)
  const guests = Math.max(LIMITS.bookingGuestsMin, Math.min(LIMITS.bookingGuestsMax, Math.round(input.guests)))

  if (!guestName) throw new Error('Please enter your name.')
  if (guestPhone.length < LIMITS.bookingGuestPhoneMin) throw new Error('Please enter a valid phone or WhatsApp number.')
  if (!guestEmail || !isValidEmail(guestEmail)) {
    throw new Error('Please enter a valid email address so we can track your booking.')
  }

  const lockCheck = await checkActiveTourBookingLock({
    tourId: input.tour.id,
    tourLabel: input.tour.shortName || input.tour.name,
    email: guestEmail,
    userId: currentUser.uid,
  })
  if (lockCheck.locked) {
    throw new Error(
      lockCheck.message ??
      formatDuplicateBookingMessage(input.tour.shortName || input.tour.name, guestEmail, lockCheck.existingRef)
    )
  }

  const spamCheck = bookingSpamGuard.check()
  if (!spamCheck.allowed) {
    throw new Error(spamCheck.reason ?? 'Please wait a moment before submitting another booking request.')
  }

  const reference = generateBookingReference()
  const ref = doc(collection(db, 'bookings'))
  const path = `bookings/${ref.id}`

  const payload: Record<string, unknown> = {
    reference,
    tourId: input.tour.id.slice(0, LIMITS.id),
    tourName: input.tour.name.slice(0, LIMITS.tourName),
    optionId: input.option.id.slice(0, LIMITS.bookingOptionId),
    optionLabel: input.option.label.slice(0, LIMITS.bookingOptionLabel),
    unitPrice: typeof input.option.price === 'number' ? input.option.price : null,
    date: input.date.trim().slice(0, LIMITS.bookingDate),
    guests,
    guestName,
    guestEmail,
    guestPhone,
    notes,
    status: 'pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }

  payload.userId = currentUser.uid.slice(0, LIMITS.id)

  try {
    if (lockCheck.rulesAvailable && lockCheck.lockId) {
      const batch = writeBatch(db)
      batch.set(ref, payload)
      batch.set(doc(db, 'bookingLocks', lockCheck.lockId), {
        tourId: String(payload.tourId),
        bookingId: ref.id,
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
      await batch.commit()
    } else {
      await setDoc(ref, payload)
    }

    recordLocalBookingLock(lockCheck.lockId, reference, String(payload.tourName))
    bookingSpamGuard.record()
    const idToken = await currentUser.getIdToken().catch(() => undefined)
    void notifyBookingAlert(
      {
        reference,
        bookingId: ref.id,
        lockId: lockCheck.rulesAvailable && lockCheck.lockId ? lockCheck.lockId : undefined,
        tourName: String(payload.tourName),
        optionLabel: String(payload.optionLabel),
        unitPrice: typeof payload.unitPrice === 'number' ? payload.unitPrice : null,
        date: String(payload.date),
        guests,
        guestName,
        guestEmail,
        guestPhone,
        notes,
      },
      idToken
    )
    return { id: ref.id, reference }
  } catch (error) {
    if (lockCheck.rulesAvailable && isPermissionDeniedError(error)) {
      // Concurrent submission or rule block while lock already existed
      const recheck = lockCheck.lockId
        ? await getDoc(doc(db, 'bookingLocks', lockCheck.lockId)).catch(() => null)
        : null
      if (recheck?.exists()) {
        throw new Error(formatDuplicateBookingMessage(input.tour.shortName || input.tour.name, guestEmail))
      }
    }
    handleFirestoreError(error, OperationType.CREATE, path)
  }
}

// Customer read: fetch bookings belonging to the signed-in user (sorted client-side to avoid composite index).
export async function fetchUserBookings(uid: string): Promise<BookingRecord[]> {
  assertCurrentUser(uid)
  const path = 'bookings'
  try {
    const q = query(collection(db, path), where('userId', '==', uid), limit(50))
    const snap = await getDocs(q)
    return snap.docs
      .map(d => mapBooking(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path)
  }
}

// Customer live subscription: reflects Pending -> Confirmed updates in real time.
export function subscribeUserBookings(
  uid: string,
  onUpdate: (bookings: BookingRecord[]) => void,
  onError?: (error: Error) => void
): () => void {
  if (!uid.trim() || !auth.currentUser || auth.currentUser.uid !== uid.trim()) {
    onError?.(new Error('Unauthorized access: you can only subscribe to your own bookings.'))
    return () => {}
  }
  const q = query(collection(db, 'bookings'), where('userId', '==', uid), limit(50))
  return onSnapshot(
    q,
    snap => {
      const items = snap.docs
        .map(d => mapBooking(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => b.createdAtMs - a.createdAtMs)
      onUpdate(items)
    },
    err => {
      if (onError) onError(err)
    }
  )
}

function buildUserProfilePayload(profile: Omit<UserProfile, 'uid' | 'createdAtMs' | 'updatedAtMs'>) {
  const cleanPhoto = profile.photoUrl.trim()
  if (cleanPhoto && !isValidImageSrc(cleanPhoto)) {
    throw new Error('Profile photo URL must start with https://')
  }
  const travelStyle = VALID_TRAVEL_STYLES.includes(profile.travelStyle) ? profile.travelStyle : 'Balanced'
  const preferredContact = VALID_CONTACTS.includes(profile.preferredContact) ? profile.preferredContact : 'whatsapp'
  return {
    email: profile.email.trim().slice(0, LIMITS.profileEmail),
    fullName: profile.fullName.trim().slice(0, LIMITS.profileName),
    phone: profile.phone.trim().slice(0, LIMITS.profilePhoneMax),
    photoUrl: cleanPhoto.slice(0, LIMITS.imageUrl),
    country: profile.country.trim().slice(0, LIMITS.profileCountry),
    preferredPickupArea: profile.preferredPickupArea.trim().slice(0, LIMITS.profileArea),
    defaultHotel: profile.defaultHotel.trim().slice(0, LIMITS.profileHotel),
    defaultGuests: Math.max(LIMITS.bookingGuestsMin, Math.min(LIMITS.bookingGuestsMax, Math.round(profile.defaultGuests || 2))),
    travelStyle,
    dietaryNotes: profile.dietaryNotes.trim().slice(0, LIMITS.profileNotes),
    accessibilityNotes: profile.accessibilityNotes.trim().slice(0, LIMITS.profileNotes),
    preferredContact,
    notifyBookingUpdates: Boolean(profile.notifyBookingUpdates),
    notifyOffers: Boolean(profile.notifyOffers),
  }
}

export async function fetchUserProfile(uid: string): Promise<UserProfile | null> {
  assertCurrentUser(uid)
  try {
    const snap = await getDoc(doc(db, 'users', uid))
    if (!snap.exists()) return null
    return mapUserProfile(uid, snap.data() as Record<string, unknown>)
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${uid}`)
  }
}

export async function ensureUserProfile(input: {
  uid: string
  email?: string | null
  displayName?: string | null
  photoURL?: string | null
}): Promise<UserProfile> {
  assertCurrentUser(input.uid)
  const existing = await fetchUserProfile(input.uid).catch(() => null)
  if (existing) return existing
  const starter = createDefaultUserProfile(input)
  const payload = buildUserProfilePayload(starter)
  await setDoc(doc(db, 'users', input.uid), {
    ...payload,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
  return starter
}

export async function saveUserProfile(
  uid: string,
  profile: Omit<UserProfile, 'uid' | 'createdAtMs' | 'updatedAtMs'>,
  exists: boolean
): Promise<UserProfile> {
  assertCurrentUser(uid)
  const path = `users/${uid}`
  const payload = buildUserProfilePayload(profile)
  try {
    if (exists) {
      await updateDoc(doc(db, 'users', uid), {
        ...payload,
        updatedAt: serverTimestamp(),
      })
    } else {
      await setDoc(doc(db, 'users', uid), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    }
    const fresh = await getDoc(doc(db, 'users', uid))
    if (fresh.exists()) {
      return mapUserProfile(uid, fresh.data() as Record<string, unknown>)
    }
    return { uid, ...payload, createdAtMs: Date.now(), updatedAtMs: Date.now() }
  } catch (error) {
    handleFirestoreError(error, exists ? OperationType.UPDATE : OperationType.CREATE, path)
  }
}

export async function deleteUserProfile(uid: string): Promise<void> {
  assertCurrentUser(uid)
  const path = `users/${uid}`
  try {
    await deleteDoc(doc(db, 'users', uid))
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path)
  }
}

async function resolveBookingLockTarget(
  id: string,
  meta?: { tourId?: string; guestEmail?: string }
): Promise<{ tourId: string; lockId: string | null }> {
  let tourId = meta?.tourId?.trim() ?? ''
  let guestEmail = meta?.guestEmail?.trim() ?? ''
  if (!tourId || !guestEmail) {
    try {
      const snap = await getDoc(doc(db, 'bookings', id))
      if (snap.exists()) {
        const data = snap.data() as Record<string, unknown>
        if (!tourId && typeof data.tourId === 'string') tourId = data.tourId
        if (!guestEmail && typeof data.guestEmail === 'string') guestEmail = data.guestEmail
      }
    } catch {
      // Proceed with whatever metadata was supplied
    }
  }
  const lockId = guestEmail && tourId ? await computeBookingLockId(guestEmail, tourId) : null
  return { tourId, lockId }
}

export async function updateBookingStatus(
  id: string,
  status: BookingStatus,
  adminNote: string,
  meta?: { tourId?: string; guestEmail?: string }
): Promise<void> {
  const path = `bookings/${id}`
  const cleanNote = adminNote.trim().slice(0, LIMITS.bookingAdminNote)
  try {
    const { tourId, lockId } = await resolveBookingLockTarget(id, meta)

    if (lockId) {
      if (!isBookingStatusActive(status)) {
        releaseLocalBookingLock(lockId)
        try {
          const batch = writeBatch(db)
          batch.update(doc(db, 'bookings', id), {
            status,
            adminNote: cleanNote,
            updatedAt: serverTimestamp(),
          })
          batch.delete(doc(db, 'bookingLocks', lockId))
          await batch.commit()
          return
        } catch (err) {
          if (!isPermissionDeniedError(err)) throw err
          // If external Firebase console hasn't published bookingLocks rules yet, still update status cleanly.
        }
      } else if (tourId) {
        try {
          const lockRef = doc(db, 'bookingLocks', lockId)
          const existingLock = await getDoc(lockRef)
          const batch = writeBatch(db)
          batch.update(doc(db, 'bookings', id), {
            status,
            adminNote: cleanNote,
            updatedAt: serverTimestamp(),
          })
          if (!existingLock.exists()) {
            batch.set(lockRef, {
              tourId: tourId.slice(0, LIMITS.id),
              bookingId: id.slice(0, LIMITS.id),
              status: 'active',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          }
          await batch.commit()
          return
        } catch (err) {
          if (!isPermissionDeniedError(err)) throw err
        }
      }
    }

    await updateDoc(doc(db, 'bookings', id), {
      status,
      adminNote: cleanNote,
      updatedAt: serverTimestamp(),
    })
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path)
  }
}

export async function deleteBooking(
  id: string,
  meta?: { tourId?: string; guestEmail?: string }
): Promise<void> {
  const path = `bookings/${id}`
  try {
    const { lockId } = await resolveBookingLockTarget(id, meta)
    if (lockId) {
      releaseLocalBookingLock(lockId)
      try {
        const batch = writeBatch(db)
        batch.delete(doc(db, 'bookings', id))
        batch.delete(doc(db, 'bookingLocks', lockId))
        await batch.commit()
        return
      } catch (err) {
        if (!isPermissionDeniedError(err)) throw err
      }
    }
    await deleteDoc(doc(db, 'bookings', id))
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path)
  }
}

export interface SiteMediaSettings {
  storyImageUrl: string
  storyImageAlt?: string
}

export async function fetchSiteMediaSettings(): Promise<SiteMediaSettings | null> {
  try {
    const snap = await getDoc(doc(db, 'siteSettings', 'media'))
    if (!snap.exists()) return null
    const data = snap.data() as Record<string, unknown>
    if (typeof data.storyImageUrl !== 'string' || !isValidImageSrc(data.storyImageUrl)) return null
    return {
      storyImageUrl: data.storyImageUrl,
      storyImageAlt: typeof data.storyImageAlt === 'string' ? data.storyImageAlt : undefined,
    }
  } catch {
    // Gracefully fall back if minimal rules haven't enabled siteSettings yet.
    return null
  }
}

export async function saveSiteMediaSettings(settings: SiteMediaSettings): Promise<void> {
  if (!isValidImageSrc(settings.storyImageUrl)) {
    throw new Error('Upload a photo to Cloudinary or enter a valid HTTPS image URL.')
  }
  const path = 'siteSettings/media'
  try {
    await setDoc(doc(db, 'siteSettings', 'media'), {
      storyImageUrl: settings.storyImageUrl.trim().slice(0, LIMITS.imageUrl),
      storyImageAlt: (settings.storyImageAlt?.trim() || 'Coconut palms along the warm Sri Lankan coastline').slice(0, LIMITS.slideAlt),
      updatedAt: serverTimestamp(),
    })
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path)
  }
}


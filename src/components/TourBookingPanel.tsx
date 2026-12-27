import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { AlertCircle, ArrowUpRight, Check, CheckCircle2, Sparkles, User as UserIcon } from 'lucide-react'
import { Link } from 'react-router-dom'
import { site } from '../config/site'
import { useAuth } from '../contexts/AuthContext'
import { bookingLink, localToday, whatsappLink } from '../lib/booking'
import { findBlockingUserBooking, formatDuplicateBookingMessage } from '../lib/bookingLocks'
import { checkActiveTourBookingLock, submitBooking, subscribeUserBookings } from '../lib/firestoreService'
import {
  mergePickupNote,
  PICKUP_COVERAGE_SHORT,
  PICKUP_FLEXIBLE_OPTION,
  PICKUP_LOCATION_GROUPS,
} from '../lib/pickupLocations'
import { calculateOptionPricing, clampGuestCount, getGuestOptions, getTourGuestBounds } from '../lib/pricing'
import { isValidEmail, isValidHttpsUrl, LIMITS } from '../lib/validation'
import type { BookingDetails, BookingRecord, Tour, TourOption } from '../types'
import { WhatsAppIcon } from './WhatsAppIcon'

interface Props {
  tour: Tour
  option: TourOption
  booking: BookingDetails
  onBookingChange: (patch: Partial<BookingDetails>) => void
}

export function TourBookingPanel({ tour, option, booking, onBookingChange }: Props) {
  const rawGygUrl = (tour.getYourGuideUrl ?? site.getYourGuideUrl ?? '').trim()
  const gygUrl = rawGygUrl && isValidHttpsUrl(rawGygUrl) ? rawGygUrl : null
  const { user, profile, openAuthModal } = useAuth()
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmedRef, setConfirmedRef] = useState<string | null>(null)
  const [pickupArea, setPickupArea] = useState('')
  const [websiteTrap, setWebsiteTrap] = useState('')
  const [userBookings, setUserBookings] = useState<BookingRecord[]>([])
  const [remoteLock, setRemoteLock] = useState<{
    locked: boolean
    existingRef?: string
    message?: string
  } | null>(null)

  const userUid = user?.uid ?? null
  const preferredPickupArea = profile?.preferredPickupArea ?? ''
  const effectiveEmail = (booking.email.trim() || user?.email?.trim() || '').trim()
  const tourLabel = tour.shortName || tour.name

  useEffect(() => {
    if (!userUid) {
      setPickupArea('')
      setUserBookings([])
      return
    }
    if (preferredPickupArea) {
      setPickupArea(prev => prev || preferredPickupArea)
    }
    return subscribeUserBookings(
      userUid,
      items => setUserBookings(items),
      () => setUserBookings([])
    )
  }, [userUid, preferredPickupArea])

  const signedInBlocking = useMemo(
    () => (userUid ? findBlockingUserBooking(userBookings, tour.id, effectiveEmail) : null),
    [userUid, userBookings, tour.id, effectiveEmail]
  )

  const userBookingsKey = useMemo(
    () => userBookings.filter(b => b.tourId === tour.id).map(b => `${b.id}:${b.status}`).join(','),
    [userBookings, tour.id]
  )

  const isConfirmed = Boolean(confirmedRef)

  useEffect(() => {
    if (isConfirmed || !isValidEmail(effectiveEmail)) {
      setRemoteLock(null)
      return
    }
    let cancelled = false
    const timer = window.setTimeout(() => {
      void checkActiveTourBookingLock({
        tourId: tour.id,
        tourLabel,
        email: effectiveEmail,
        userId: userUid,
      })
        .then(res => {
          if (cancelled) return
          setRemoteLock(
            res.locked
              ? { locked: true, existingRef: res.existingRef, message: res.message }
              : null
          )
        })
        .catch(() => {
          if (!cancelled) setRemoteLock(null)
        })
    }, 280)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [tour.id, tourLabel, effectiveEmail, userUid, isConfirmed, userBookingsKey])

  const activeLockMessage = signedInBlocking
    ? formatDuplicateBookingMessage(
        tourLabel,
        effectiveEmail || signedInBlocking.guestEmail,
        signedInBlocking.reference
      )
    : remoteLock?.locked
      ? (remoteLock.message ?? formatDuplicateBookingMessage(tourLabel, effectiveEmail, remoteLock.existingRef))
      : null

  const { min: minGuests, max: maxGuests } = getTourGuestBounds(tour, option)
  const effectiveGuests = clampGuestCount(booking.guests, minGuests, maxGuests)
  const guestOptions = getGuestOptions(minGuests, maxGuests)
  const pricing = calculateOptionPricing(option, effectiveGuests)

  async function handleBookSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    if (websiteTrap.trim().length > 0) {
      // Silently ignore automated spam bot submissions.
      return
    }
    if (!user) {
      setError('Please sign in before booking this tour.')
      openAuthModal('signin')
      return
    }
    if (!booking.name.trim()) {
      setError('Please enter your name.')
      return
    }
    if (booking.phone.trim().length < LIMITS.bookingGuestPhoneMin) {
      setError('Please enter a valid WhatsApp or phone number.')
      return
    }
    if (!isValidEmail(effectiveEmail)) {
      setError('Please enter a valid email address so we can track your booking.')
      return
    }
    if (activeLockMessage) {
      setError(activeLockMessage)
      return
    }
    setSubmitting(true)
    try {
      const result = await submitBooking({
        tour,
        option,
        date: booking.date,
        guests: effectiveGuests,
        guestName: booking.name,
        guestEmail: effectiveEmail,
        guestPhone: booking.phone,
        notes: mergePickupNote(pickupArea, booking.notes),
        userId: user?.uid ?? null,
      })
      setConfirmedRef(result.reference)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send your booking request right now.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <aside id="tour-booking" className="detail-booking" aria-label="Plan and book this tour">
      <div className="detail-booking-card">
        {confirmedRef ? (
          <div className="booking-success-card" role="status">
            <CheckCircle2 size={32} color="#166534" style={{ marginInline: 'auto' }} />
            <h4>Request sent!</h4>
            <p>Your booking reference for <strong>{tour.shortName}</strong>:</p>
            <span className="booking-ref-badge">{confirmedRef}</span>
            <div className="booking-success-actions">
              {user && (
                <Link to="/account" className="button button-green detail-book-button">
                  View booking status <ArrowUpRight size={16} />
                </Link>
              )}
              <a
                className={user ? 'admin-btn-quiet' : 'button button-green detail-book-button'}
                style={{ justifyContent: 'center' }}
                href={bookingLink(booking, tour)}
                target="_blank"
                rel="noopener noreferrer"
              >
                <WhatsAppIcon size={18} /> Follow up on WhatsApp <ArrowUpRight size={16} />
              </a>
              <button
                type="button"
                className="admin-btn-quiet"
                style={{ justifyContent: 'center' }}
                onClick={() => {
                  setError(null)
                  setConfirmedRef(null)
                }}
              >
                Back to tour form
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleBookSubmit} noValidate={!user} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <span className="eyebrow">MAKE THIS DAY YOURS</span>
            <div className="detail-price" aria-live="polite">
              {pricing.formattedTotal !== null ? (
                pricing.isPerPerson ? (
                  <>
                    <strong>${pricing.formattedTotal}</strong>
                    <span>
                      USD total · {effectiveGuests} {effectiveGuests === 1 ? 'traveller' : 'travellers'} (${pricing.formattedUnit}/person)
                    </span>
                  </>
                ) : (
                  <>
                    <span>From</span>
                    <strong>${pricing.formattedUnit}</strong>
                    <span>USD · starting rate</span>
                  </>
                )
              ) : (
                <strong className="quote-heading">Your day.<br />Your personal quote.</strong>
              )}
            </div>
            <p className="detail-price-description">{option.description}</p>
            {user ? (
              <div className="booking-account-bar booking-account-bar-signed-in" style={{ marginBottom: 0 }}>
                <span className="booking-account-bar-text">
                  <Sparkles size={13} /> Auto-filled from profile
                </span>
                <Link to="/account?tab=profile" className="booking-account-bar-action">
                  Edit
                </Link>
              </div>
            ) : (
              <div className="booking-account-bar" style={{ marginBottom: 0 }}>
                <span className="booking-account-bar-text">
                  <UserIcon size={13} /> Sign in required to book
                </span>
                <button
                  type="button"
                  className="booking-account-bar-action"
                  onClick={() => openAuthModal('signin')}
                >
                  Sign in
                </button>
              </div>
            )}
            {activeLockMessage && (
              <div className="booking-lock-notice" role="status">
                <AlertCircle size={17} aria-hidden="true" />
                <div className="booking-lock-notice-body">
                  <strong>Active booking on file</strong>
                  <p>{activeLockMessage}</p>
                  {user && (
                    <Link to="/account" className="booking-lock-notice-link">
                      View booking status <ArrowUpRight size={13} />
                    </Link>
                  )}
                </div>
              </div>
            )}
            {error && (!activeLockMessage || error !== activeLockMessage) && (
              <div className="admin-banner admin-banner-error" role="alert" style={{ marginTop: 0 }}>{error}</div>
            )}
            <label>
              Pickup location
              <select
                aria-label="Pickup location"
                value={option.id}
                onChange={event => onBookingChange({ optionId: event.target.value })}
              >
                {tour.options.map(item => (
                  <option key={item.id} value={item.id}>
                    {item.label}{item.price !== null ? ` — $${item.price} USD` : ' — Custom quote'}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Your hotel area <span className="optional">(optional)</span>
              <select
                aria-label="Your hotel area"
                value={pickupArea}
                onChange={event => setPickupArea(event.target.value)}
              >
                <option value="">Choose town along our route</option>
                {PICKUP_LOCATION_GROUPS.map(group => (
                  <optgroup key={group.label} label={group.label}>
                    {group.options.map(area => (
                      <option key={area} value={area}>{area}</option>
                    ))}
                  </optgroup>
                ))}
                <option value={PICKUP_FLEXIBLE_OPTION}>{PICKUP_FLEXIBLE_OPTION}</option>
              </select>
              <span className="form-hint" style={{ marginTop: '3px' }}>{PICKUP_COVERAGE_SHORT}</span>
            </label>
            <div className="form-row">
              <label>
                Preferred date
                <input
                  aria-label="Tour date"
                  type="date"
                  min={localToday()}
                  value={booking.date}
                  onChange={event => onBookingChange({ date: event.target.value })}
                />
              </label>
              <label>
                Travellers ({minGuests}–{maxGuests})
                <select
                  aria-label="Tour travellers"
                  value={effectiveGuests}
                  onChange={event => onBookingChange({ guests: Number(event.target.value) })}
                >
                  {guestOptions.map(n => (
                    <option key={n} value={n}>
                      {n} {n === 1 ? 'person' : 'people'}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label>
              Your name
              <input
                type="text"
                required
                placeholder="Full name"
                maxLength={LIMITS.bookingGuestName}
                value={booking.name}
                onChange={event => onBookingChange({ name: event.target.value })}
              />
            </label>
            <input
              type="text"
              name="website"
              value={websiteTrap}
              onChange={event => setWebsiteTrap(event.target.value)}
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              style={{ position: 'absolute', left: '-9999px', width: '1px', height: '1px', opacity: 0, pointerEvents: 'none' }}
            />
            <label>
              WhatsApp / phone
              <input
                type="tel"
                required
                placeholder="+94 71 234 5678"
                maxLength={LIMITS.bookingGuestPhoneMax}
                value={booking.phone}
                onChange={event => onBookingChange({ phone: event.target.value })}
              />
            </label>
            <label>
              Email
              <input
                type="email"
                required
                placeholder="you@example.com"
                maxLength={LIMITS.bookingGuestEmail}
                value={booking.email}
                onChange={event => {
                  setError(null)
                  onBookingChange({ email: event.target.value })
                }}
              />
            </label>
            {(minGuests > 1 || maxGuests < LIMITS.bookingGuestsMax) && (
              <p className="form-hint">
                Accepted group size: {minGuests}–{maxGuests} {maxGuests === 1 ? 'traveller' : 'travellers'}.
              </p>
            )}
            <button
              type="submit"
              className="button button-green detail-book-button"
              disabled={Boolean(user) && (submitting || Boolean(activeLockMessage))}
            >
              {!user
                ? 'Sign in to book'
                : submitting
                  ? 'Sending request…'
                  : activeLockMessage
                    ? 'Active booking on file'
                    : 'Book this tour'}{' '}
              <ArrowUpRight size={16} />
            </button>
            <a
              className="admin-btn-quiet"
              style={{ justifyContent: 'center' }}
              href={bookingLink(booking, tour)}
              target="_blank"
              rel="noopener noreferrer"
            >
              <WhatsAppIcon size={16} /> Or ask on WhatsApp
            </a>
            <span className="detail-enquiry-note"><Check size={13} /> Enquire first. We confirm every detail with you.</span>
            <div className="gyg-link">
              {gygUrl ? (
                <a href={gygUrl} target="_blank" rel="noopener noreferrer">View on GetYourGuide <ArrowUpRight size={13} /></a>
              ) : (
                <a href={whatsappLink(`Hello Zenvora! Could you share the GetYourGuide listing for ${tour.name}, if available?`)} target="_blank" rel="noopener noreferrer">Prefer GetYourGuide? Ask for the listing <ArrowUpRight size={13} /></a>
              )}
            </div>
          </form>
        )}
      </div>

      <div className="detail-help">
        <WhatsAppIcon size={18} />
        <p>
          Not quite your day?<br />
          <a href={whatsappLink(`Hello Zenvora! I’d like to customise the ${tour.shortName} experience.`)} target="_blank" rel="noopener noreferrer">
            Let’s make it more you.
          </a>
        </p>
      </div>
    </aside>
  )
}

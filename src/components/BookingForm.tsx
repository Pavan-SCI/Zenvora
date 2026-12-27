import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { AlertCircle, ArrowUpRight, Check, CheckCircle2, MessageCircle, Sparkles, User as UserIcon } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { localToday, whatsappLink } from '../lib/booking'
import { findBlockingUserBooking, formatDuplicateBookingMessage } from '../lib/bookingLocks'
import { checkActiveTourBookingLock, submitBooking, subscribeUserBookings } from '../lib/firestoreService'
import {
  mergePickupNote,
  PICKUP_COVERAGE_SHORT,
  PICKUP_FLEXIBLE_OPTION,
  PICKUP_LOCATION_GROUPS,
} from '../lib/pickupLocations'
import { clampGuestCount, getGuestOptions } from '../lib/pricing'
import { buildAutoFillNotes } from '../lib/profile'
import { isValidEmail, LIMITS } from '../lib/validation'
import type { BookingDetails, BookingRecord, Tour, TourOption } from '../types'
import { Reveal } from './Reveal'
import { ScrollSection } from './ScrollSection'
import { TextReveal } from './TextReveal'
import { WhatsAppIcon } from './WhatsAppIcon'

interface Props { booking: BookingDetails; onBookingChange: (patch: Partial<BookingDetails>) => void }

const CUSTOM_TOUR_STUB = {
  id: 'custom-trip',
  name: 'Custom Sri Lanka Trip',
} as Tour

export function BookingForm({ booking, onBookingChange }: Props) {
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
    () => (userUid ? findBlockingUserBooking(userBookings, CUSTOM_TOUR_STUB.id, effectiveEmail) : null),
    [userUid, userBookings, effectiveEmail]
  )

  const userBookingsKey = useMemo(
    () => userBookings.filter(b => b.tourId === CUSTOM_TOUR_STUB.id).map(b => `${b.id}:${b.status}`).join(','),
    [userBookings]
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
        tourId: CUSTOM_TOUR_STUB.id,
        tourLabel: CUSTOM_TOUR_STUB.name,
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
  }, [effectiveEmail, userUid, isConfirmed, userBookingsKey])

  const activeLockMessage = signedInBlocking
    ? formatDuplicateBookingMessage(
        CUSTOM_TOUR_STUB.name,
        effectiveEmail || signedInBlocking.guestEmail,
        signedInBlocking.reference
      )
    : remoteLock?.locked
      ? (remoteLock.message ?? formatDuplicateBookingMessage(CUSTOM_TOUR_STUB.name, effectiveEmail, remoteLock.existingRef))
      : null

  const minGuests = LIMITS.bookingGuestsMin
  const maxGuests = LIMITS.bookingGuestsMax
  const effectiveGuests = clampGuestCount(booking.guests, minGuests, maxGuests)
  const guestOptions = getGuestOptions(minGuests, maxGuests)

  const customWhatsAppMessage = [
    `Hello Zenvora! I’d love to plan a custom Sri Lanka trip${confirmedRef ? ` (Ref: ${confirmedRef})` : ''}.`,
    booking.name.trim() ? `Name: ${booking.name.trim()}` : '',
    `Travellers: ${effectiveGuests}`,
    booking.date ? `Preferred date: ${booking.date}` : 'Date: Flexible',
    pickupArea ? `Hotel area: ${pickupArea}` : '',
    booking.notes.trim() ? `Details: ${booking.notes.trim()}` : '',
  ]
    .filter(Boolean)
    .join('\n')

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    if (websiteTrap.trim().length > 0) {
      // Silently ignore automated spam bot submissions.
      return
    }
    if (!user) {
      setError('Please sign in to submit your custom trip request.')
      openAuthModal('signin')
      return
    }
    if (!booking.name.trim()) {
      setError('Please enter your name so we know who to welcome.')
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
      const optionLabel = (pickupArea && pickupArea !== PICKUP_FLEXIBLE_OPTION
        ? pickupArea
        : 'Custom itinerary request'
      ).slice(0, LIMITS.bookingOptionLabel)
      const customOption: TourOption = {
        id: 'custom-request',
        label: optionLabel,
        price: null,
        priceUnit: 'starting rate',
        description: 'Custom Sri Lanka itinerary request',
        pickup: optionLabel,
        minGuests: 1,
      }
      const result = await submitBooking({
        tour: CUSTOM_TOUR_STUB,
        option: customOption,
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
      setError(err instanceof Error ? err.message : 'Unable to send your request right now.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <ScrollSection id="plan-your-trip" className="booking-section" effect="curtain">
      <div className="container booking-layout">
        <Reveal className="booking-intro" direction="left">
          <span className="eyebrow"><span className="eyebrow-line" /> YOUR NEXT GOOD STORY</span>
          <TextReveal lines={['Got a day?', 'Let’s make it', 'a great one.']} accentLine={2} />
          <p>Share your ideas, preferred date, and hotel area — our local team will tailor a private Sri Lanka itinerary and send your personal quote.</p>
          <div className="booking-steps">
            <span><i>01</i> Tell us what you’d love to see</span>
            <span><i>02</i> We confirm your custom plan &amp; price</span>
            <span><i>03</i> Make some island memories</span>
          </div>
          <span className="booking-personal-note"><MessageCircle size={18} /> Instant reference code. No upfront payment needed.</span>
        </Reveal>

        <Reveal className="booking-form-card" effect="unfold" direction="right" delay={0.18}>
          {confirmedRef ? (
            <div className="booking-success-card" role="status">
              <CheckCircle2 size={36} color="#166534" style={{ marginInline: 'auto' }} />
              <h4>Custom trip request received!</h4>
              <p>
                Thank you, {booking.name}. We saved your custom itinerary request and our local team will reach out shortly with a tailored plan and quote.
              </p>
              <span className="booking-ref-badge">{confirmedRef}</span>
              <div className="booking-success-actions">
                {user && (
                  <Link to="/account" className="button button-green" style={{ justifyContent: 'center' }}>
                    View booking status <ArrowUpRight size={16} />
                  </Link>
                )}
                <a
                  href={whatsappLink(customWhatsAppMessage)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={user ? 'admin-btn-quiet' : 'button button-green'}
                  style={{ justifyContent: 'center' }}
                >
                  <WhatsAppIcon size={18} /> Chat with us on WhatsApp <ArrowUpRight size={16} />
                </a>
                {!user && (
                  <button
                    type="button"
                    className="admin-btn-quiet"
                    style={{ justifyContent: 'center' }}
                    onClick={() => openAuthModal('signup')}
                  >
                    Create account to save future details
                  </button>
                )}
                <button
                  type="button"
                  className="admin-btn-quiet"
                  style={{ justifyContent: 'center' }}
                  onClick={() => {
                    setError(null)
                    setConfirmedRef(null)
                    onBookingChange({
                      date: '',
                      notes: profile ? buildAutoFillNotes(profile) : '',
                      ...(user ? {} : { name: '', email: '', phone: '' }),
                    })
                  }}
                >
                  Plan another custom trip
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="form-heading">
                <h3>Plan your custom trip.</h3>
                <span>No booking fees · personal quote from our team.</span>
              </div>
              {user ? (
                <div className="booking-account-bar booking-account-bar-signed-in">
                  <span className="booking-account-bar-text">
                    <Sparkles size={14} /> Auto-filled from your profile
                  </span>
                  <Link to="/account?tab=profile" className="booking-account-bar-action">
                    Edit profile
                  </Link>
                </div>
              ) : (
                <div className="booking-account-bar">
                  <span className="booking-account-bar-text">
                    <UserIcon size={14} /> Sign in required to submit a booking request.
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
              <form onSubmit={handleSubmit} noValidate={!user}>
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
                {activeLockMessage && (
                  <div className="booking-lock-notice" role="status">
                    <AlertCircle size={17} aria-hidden="true" />
                    <div className="booking-lock-notice-body">
                      <strong>Active custom trip request on file</strong>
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
                  Your name
                  <input
                    name="name"
                    required
                    autoComplete="name"
                    placeholder="Full name"
                    value={booking.name}
                    maxLength={LIMITS.bookingGuestName}
                    onChange={event => onBookingChange({ name: event.target.value })}
                  />
                </label>
                <div className="form-row">
                  <label>
                    WhatsApp / phone
                    <input
                      name="phone"
                      type="tel"
                      required
                      autoComplete="tel"
                      placeholder="+94 71 234 5678"
                      value={booking.phone}
                      maxLength={LIMITS.bookingGuestPhoneMax}
                      onChange={event => onBookingChange({ phone: event.target.value })}
                    />
                  </label>
                  <label>
                    Email
                    <input
                      name="email"
                      type="email"
                      required
                      autoComplete="email"
                      placeholder="you@example.com"
                      value={booking.email}
                      maxLength={LIMITS.bookingGuestEmail}
                      onChange={event => {
                        setError(null)
                        onBookingChange({ email: event.target.value })
                      }}
                    />
                  </label>
                </div>
                <div className="form-row">
                  <label>
                    Preferred date
                    <input
                      type="date"
                      name="date"
                      min={localToday()}
                      value={booking.date}
                      onChange={event => onBookingChange({ date: event.target.value })}
                      aria-describedby="flexible-date-note"
                    />
                  </label>
                  <label>
                    Travellers ({minGuests}–{maxGuests})
                    <select
                      name="guests"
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
                <span className="form-hint" id="flexible-date-note">Dates flexible? You can leave the date open.</span>
                <label>
                  Your hotel area <span className="optional">(optional)</span>
                  <select
                    name="pickupArea"
                    value={pickupArea}
                    onChange={event => setPickupArea(event.target.value)}
                  >
                    <option value="">Choose town along our pickup route</option>
                    {PICKUP_LOCATION_GROUPS.map(group => (
                      <optgroup key={group.label} label={group.label}>
                        {group.options.map(area => (
                          <option key={area} value={area}>{area}</option>
                        ))}
                      </optgroup>
                    ))}
                    <option value={PICKUP_FLEXIBLE_OPTION}>{PICKUP_FLEXIBLE_OPTION}</option>
                  </select>
                  <span className="form-hint" style={{ marginTop: '4px' }}>{PICKUP_COVERAGE_SHORT}</span>
                </label>
                <label>
                  Tell us about your trip <span className="optional">(optional)</span>
                  <textarea
                    name="notes"
                    rows={3}
                    placeholder="Places you’d like to visit, your hotel name along Galle Road (Colombo–Ahungalla) or near Kandy town, occasion, or custom stops…"
                    maxLength={LIMITS.bookingNotes}
                    value={booking.notes}
                    onChange={event => onBookingChange({ notes: event.target.value })}
                  />
                </label>
                <button
                  type="submit"
                  className="button button-green form-submit"
                  disabled={Boolean(user) && (submitting || Boolean(activeLockMessage))}
                >
                  {!user
                    ? 'Sign in to send request'
                    : submitting
                      ? 'Sending request…'
                      : activeLockMessage
                        ? 'Active request on file'
                        : 'Send custom request'}{' '}
                  <ArrowUpRight size={18} />
                </button>
                <p className="form-reassurance"><Check size={13} /> Saved instantly · no payment required to enquire</p>
              </form>
            </>
          )}
        </Reveal>
      </div>
    </ScrollSection>
  )
}

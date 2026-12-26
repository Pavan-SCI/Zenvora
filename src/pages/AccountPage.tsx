import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  AlertCircle,
  ArrowUpRight,
  Calendar,
  CalendarCheck,
  CheckCircle2,
  Clock,
  Compass,
  KeyRound,
  LogOut,
  Mail,
  MapPin,
  MessageSquareText,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  User as UserIcon,
  Users,
  XCircle,
} from 'lucide-react'
import { AuthPanel } from '../components/AuthPanel'
import { WhatsAppIcon } from '../components/WhatsAppIcon'
import { useAuth } from '../contexts/AuthContext'
import { whatsappLink } from '../lib/booking'
import { fetchUserBookings, subscribeUserBookings } from '../lib/firestoreService'
import {
  BOOKING_STATUS_META,
  CONTACT_PREFERENCES,
  formatBookingDate,
  formatTimestamp,
  getDisplayInitials,
  PICKUP_FLEXIBLE_OPTION,
  TRAVEL_STYLES,
} from '../lib/profile'
import { PICKUP_LOCATION_GROUPS } from '../lib/pickupLocations'
import { LIMITS } from '../lib/validation'
import type { BookingRecord, BookingStatus, ContactPreference, TravelStyle } from '../types'

type AccountTab = 'bookings' | 'profile' | 'settings'
type FilterStatus = 'all' | BookingStatus

function StatusIcon({ status }: { status: BookingStatus }) {
  if (status === 'confirmed') return <CheckCircle2 size={14} />
  if (status === 'completed') return <CalendarCheck size={14} />
  if (status === 'cancelled') return <XCircle size={14} />
  return <Clock size={14} />
}

function formatBookingTotal(record: BookingRecord): { main: string; sub: string } {
  if (record.unitPrice === null) {
    return { main: 'Custom quote', sub: 'Price confirmed with our team' }
  }
  const total = record.unitPrice * record.guests
  const fmtUnit = record.unitPrice.toLocaleString('en-US')
  const fmtTotal = total.toLocaleString('en-US')
  return {
    main: `$${fmtTotal} USD`,
    sub: `${record.guests} ${record.guests === 1 ? 'person' : 'people'} × $${fmtUnit}`,
  }
}

export default function AccountPage() {
  const {
    user,
    profile,
    profileLoading,
    profileSyncWarning,
    authReady,
    isAdmin,
    admin2faRequired,
    saveProfile,
    removeProfileData,
    sendPasswordReset,
    resendVerificationEmail,
    signOutUser,
  } = useAuth()

  const [searchParams, setSearchParams] = useSearchParams()
  const rawTab = searchParams.get('tab')
  const activeTab: AccountTab = rawTab === 'profile' || rawTab === 'settings' ? rawTab : 'bookings'

  const [bookings, setBookings] = useState<BookingRecord[]>([])
  const [bookingsLoading, setBookingsLoading] = useState(false)
  const [bookingsError, setBookingsError] = useState<string | null>(null)
  const [statusFilter, setStatusFilter] = useState<FilterStatus>('all')
  const [refreshing, setRefreshing] = useState(false)

  // Profile form state
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [country, setCountry] = useState('')
  const [preferredPickupArea, setPreferredPickupArea] = useState('')
  const [defaultHotel, setDefaultHotel] = useState('')
  const [defaultGuests, setDefaultGuests] = useState(2)
  const [travelStyle, setTravelStyle] = useState<TravelStyle>('Balanced')
  const [dietaryNotes, setDietaryNotes] = useState('')
  const [accessibilityNotes, setAccessibilityNotes] = useState('')
  const [profileSaving, setProfileSaving] = useState(false)
  const [profileMessage, setProfileMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  // Settings form state
  const [preferredContact, setPreferredContact] = useState<ContactPreference>('whatsapp')
  const [notifyBookingUpdates, setNotifyBookingUpdates] = useState(true)
  const [notifyOffers, setNotifyOffers] = useState(false)
  const [settingsSaving, setSettingsSaving] = useState(false)
  const [settingsMessage, setSettingsMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [securityNotice, setSecurityNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)
  const [deletingProfile, setDeletingProfile] = useState(false)

  const uid = user?.uid ?? null
  const isPasswordAccount = Boolean(user?.providerData?.some(p => p.providerId === 'password'))

  // Hydrate profile & settings form fields from Firestore profile
  useEffect(() => {
    if (!profile) return
    setFullName(profile.fullName || user?.displayName || '')
    setPhone(profile.phone || '')
    setCountry(profile.country || '')
    setPreferredPickupArea(profile.preferredPickupArea || '')
    setDefaultHotel(profile.defaultHotel || '')
    setDefaultGuests(profile.defaultGuests || 2)
    setTravelStyle(profile.travelStyle || 'Balanced')
    setDietaryNotes(profile.dietaryNotes || '')
    setAccessibilityNotes(profile.accessibilityNotes || '')
    setPreferredContact(profile.preferredContact || 'whatsapp')
    setNotifyBookingUpdates(profile.notifyBookingUpdates !== false)
    setNotifyOffers(Boolean(profile.notifyOffers))
  }, [profile, user?.displayName])

  // Subscribe to signed-in user's bookings for live Pending -> Confirmed updates
  useEffect(() => {
    if (!uid) {
      setBookings([])
      setBookingsError(null)
      setBookingsLoading(false)
      return
    }
    setBookingsLoading(true)
    setBookingsError(null)
    const unsubscribe = subscribeUserBookings(
      uid,
      items => {
        setBookings(items)
        setBookingsLoading(false)
        setBookingsError(null)
      },
      () => {
        setBookingsLoading(false)
        setBookingsError(
          'Unable to load your bookings right now. Make sure the latest Firestore rules are published in Firebase Console.'
        )
      }
    )
    return unsubscribe
  }, [uid])

  function setTab(next: AccountTab) {
    setSearchParams(next === 'bookings' ? {} : { tab: next }, { replace: true })
  }

  async function handleRefreshBookings() {
    if (!uid) return
    setRefreshing(true)
    setBookingsError(null)
    try {
      const items = await fetchUserBookings(uid)
      setBookings(items)
    } catch {
      setBookingsError('Could not refresh booking status right now. Please try again shortly.')
    } finally {
      setRefreshing(false)
    }
  }

  async function handleSaveProfile(event: FormEvent) {
    event.preventDefault()
    setProfileMessage(null)
    if (!fullName.trim()) {
      setProfileMessage({ type: 'error', text: 'Please enter your full name.' })
      return
    }
    setProfileSaving(true)
    try {
      await saveProfile({
        fullName: fullName.trim(),
        phone: phone.trim(),
        photoUrl: user?.photoURL ?? profile?.photoUrl ?? '',
        country: country.trim(),
        preferredPickupArea,
        defaultHotel: defaultHotel.trim(),
        defaultGuests,
        travelStyle,
        dietaryNotes: dietaryNotes.trim(),
        accessibilityNotes: accessibilityNotes.trim(),
      })
      setProfileMessage({
        type: 'success',
        text: 'Profile saved! Your future booking forms will automatically fill with these details.',
      })
    } catch (err) {
      setProfileMessage({
        type: 'error',
        text: err instanceof Error && err.message.includes('PERMISSION_DENIED')
          ? 'Could not save to cloud yet. Please publish the updated Firestore rules in Firebase Console.'
          : err instanceof Error
          ? err.message
          : 'Unable to save profile right now.',
      })
    } finally {
      setProfileSaving(false)
    }
  }

  async function handleSaveSettings(event: FormEvent) {
    event.preventDefault()
    setSettingsMessage(null)
    setSettingsSaving(true)
    try {
      await saveProfile({
        preferredContact,
        notifyBookingUpdates,
        notifyOffers,
      })
      setSettingsMessage({
        type: 'success',
        text: 'Your communication and notification preferences have been saved.',
      })
    } catch (err) {
      setSettingsMessage({
        type: 'error',
        text: err instanceof Error && err.message.includes('PERMISSION_DENIED')
          ? 'Could not save settings yet. Please publish the updated Firestore rules in Firebase Console.'
          : 'Unable to save settings right now.',
      })
    } finally {
      setSettingsSaving(false)
    }
  }

  async function handleResendVerification() {
    setSecurityNotice(null)
    try {
      await resendVerificationEmail()
      setSecurityNotice({
        type: 'success',
        text: 'Verification email sent! Please check your inbox and click the link.',
      })
    } catch {
      setSecurityNotice({
        type: 'error',
        text: 'Please wait a moment before requesting another verification email.',
      })
    }
  }

  async function handlePasswordReset() {
    if (!user?.email) return
    setSecurityNotice(null)
    const ok = await sendPasswordReset(user.email)
    if (ok) {
      setSecurityNotice({
        type: 'success',
        text: `Password reset link sent to ${user.email}.`,
      })
    } else {
      setSecurityNotice({
        type: 'error',
        text: 'Unable to send password reset email right now.',
      })
    }
  }

  async function handleDeleteProfile() {
    setDeletingProfile(true)
    try {
      await removeProfileData()
    } finally {
      setDeletingProfile(false)
      setConfirmDeleteOpen(false)
    }
  }

  const stats = useMemo(() => {
    const counts = { total: bookings.length, pending: 0, confirmed: 0, completed: 0, cancelled: 0 }
    for (const item of bookings) {
      counts[item.status] += 1
    }
    return counts
  }, [bookings])

  const filteredBookings = useMemo(() => {
    if (statusFilter === 'all') return bookings
    return bookings.filter(item => item.status === statusFilter)
  }, [bookings, statusFilter])

  const displayName = profile?.fullName || user?.displayName || 'Traveller'
  const displayAvatar = profile?.photoUrl || user?.photoURL || ''
  const initials = getDisplayInitials(displayName, user?.email)

  if (!authReady) {
    return (
      <main id="main-content" className="account-page">
        <div className="container" role="status">Loading your account…</div>
      </main>
    )
  }

  if (!user) {
    return (
      <main id="main-content" className="account-page">
        <div className="container account-signed-out">
          <div className="account-welcome-copy">
            <span className="eyebrow"><span className="eyebrow-line" /> YOUR PRIVATE TRAVEL HUB</span>
            <h1>
              Plan effortlessly.<br />
              Travel <em>personally.</em>
            </h1>
            <p>
              Sign in to keep your Sri Lanka journeys in one quiet place. Save your contact and pickup details once, skip retyping on future requests, and see live confirmation updates straight from our team.
            </p>
            <div className="account-feature-list">
              <div className="account-feature-item">
                <span className="account-feature-icon"><Sparkles size={18} /></span>
                <div>
                  <strong>Instant booking auto-fill</strong>
                  <span>Your name, WhatsApp, email, default hotel, and group size fill automatically whenever you book.</span>
                </div>
              </div>
              <div className="account-feature-item">
                <span className="account-feature-icon"><CalendarCheck size={18} /></span>
                <div>
                  <strong>Live booking status tracking</strong>
                  <span>Check whether each trip is Pending confirmation, Confirmed, or Completed — plus read notes from our coordinator.</span>
                </div>
              </div>
              <div className="account-feature-item">
                <span className="account-feature-icon"><Settings size={18} /></span>
                <div>
                  <strong>Tailored travel preferences</strong>
                  <span>Save your travel style, dietary needs, accessibility notes, and preferred contact method.</span>
                </div>
              </div>
            </div>
          </div>

          <div className="account-auth-card">
            <AuthPanel showBenefits={false} />
          </div>
        </div>
      </main>
    )
  }

  return (
    <main id="main-content" className="account-page">
      <div className="container">
        <header className="account-header">
          <div className="account-identity">
            {displayAvatar ? (
              <img
                src={displayAvatar}
                alt={displayName}
                className="account-avatar-lg"
                referrerPolicy="no-referrer"
              />
            ) : (
              <span className="account-avatar-lg" aria-hidden="true">{initials}</span>
            )}
            <div className="account-identity-text">
              <h1>{displayName}</h1>
              <div className="account-identity-meta">
                <span>{user.email}</span>
                {user.emailVerified ? (
                  <span className="account-verified-tag"><CheckCircle2 size={12} /> Verified</span>
                ) : (
                  <span className="account-unverified-tag"><Clock size={12} /> Unverified email</span>
                )}
                {profile?.country && <span>· {profile.country}</span>}
              </div>
            </div>
          </div>

          <div className="account-header-actions">
            {isAdmin && (
              <Link to="/zenvora-desk" className="button button-outline" style={{ minHeight: '42px', padding: '0 14px', fontSize: '13px' }}>
                <ShieldCheck size={15} /> Admin console
              </Link>
            )}
            {!isAdmin && admin2faRequired && (
              <Link to="/zenvora-desk" className="button button-outline" style={{ minHeight: '42px', padding: '0 14px', fontSize: '13px' }}>
                <ShieldCheck size={15} /> Verify admin 2FA
              </Link>
            )}
            <Link to="/#plan-your-trip" className="button button-green" style={{ minHeight: '42px', padding: '0 16px', fontSize: '13px' }}>
              Plan a new trip <ArrowUpRight size={15} />
            </Link>
            <button
              type="button"
              className="admin-btn-quiet"
              onClick={() => void signOutUser()}
              style={{ minHeight: '42px' }}
            >
              <LogOut size={15} /> Sign out
            </button>
          </div>
        </header>

        {profileSyncWarning && (
          <div className="auth-alert auth-alert-info" role="status" style={{ marginTop: '20px', marginBottom: 0 }}>
            <AlertCircle size={17} />
            <span>{profileSyncWarning}</span>
          </div>
        )}

        <section className="account-stats" aria-label="Booking summary">
          <div className="account-stat-card">
            <span>Total trips</span>
            <strong>{stats.total}</strong>
          </div>
          <div className="account-stat-card tone-pending">
            <span>Pending</span>
            <strong>{stats.pending}</strong>
          </div>
          <div className="account-stat-card tone-confirmed">
            <span>Confirmed</span>
            <strong>{stats.confirmed}</strong>
          </div>
          <div className="account-stat-card">
            <span>Completed</span>
            <strong>{stats.completed}</strong>
          </div>
        </section>

        <nav className="account-nav-tabs" aria-label="Account sections">
          <button
            type="button"
            className={`account-nav-tab ${activeTab === 'bookings' ? 'is-active' : ''}`}
            onClick={() => setTab('bookings')}
          >
            <Calendar size={16} /> My bookings
            <span className="account-tab-count">{stats.total}</span>
          </button>
          <button
            type="button"
            className={`account-nav-tab ${activeTab === 'profile' ? 'is-active' : ''}`}
            onClick={() => setTab('profile')}
          >
            <UserIcon size={16} /> Profile & preferences
          </button>
          <button
            type="button"
            className={`account-nav-tab ${activeTab === 'settings' ? 'is-active' : ''}`}
            onClick={() => setTab('settings')}
          >
            <Settings size={16} /> Settings
          </button>
        </nav>

        {activeTab === 'bookings' && (
          <section aria-label="My bookings">
            <div className="account-toolbar">
              <div className="account-filter-row" role="group" aria-label="Filter bookings by status">
                {(['all', 'pending', 'confirmed', 'completed', 'cancelled'] as const).map(status => {
                  const label = status === 'all' ? 'All' : BOOKING_STATUS_META[status].shortLabel
                  const count = status === 'all' ? stats.total : stats[status]
                  return (
                    <button
                      key={status}
                      type="button"
                      className={`account-filter-btn ${statusFilter === status ? 'is-active' : ''}`}
                      onClick={() => setStatusFilter(status)}
                    >
                      {label} ({count})
                    </button>
                  )
                })}
              </div>

              <button
                type="button"
                className="admin-btn-quiet"
                onClick={handleRefreshBookings}
                disabled={refreshing || bookingsLoading}
              >
                <RefreshCw size={14} className={refreshing ? 'spin' : ''} /> Refresh status
              </button>
            </div>

            {bookingsError && (
              <div className="auth-alert auth-alert-error" role="alert">
                <AlertCircle size={17} />
                <span>{bookingsError}</span>
              </div>
            )}

            {bookingsLoading ? (
              <div className="account-empty" role="status">
                <p>Loading your bookings…</p>
              </div>
            ) : filteredBookings.length === 0 ? (
              <div className="account-empty">
                <Compass size={32} />
                <h3>{bookings.length === 0 ? 'No bookings yet' : `No ${statusFilter} bookings`}</h3>
                <p>
                  {bookings.length === 0
                    ? 'When you request a private Sri Lanka experience while signed in, it will appear here with live Pending and Confirmed status updates.'
                    : 'Switch the status filter above to see your other bookings.'}
                </p>
                {bookings.length === 0 && (
                  <Link to="/#experiences" className="button button-green">
                    Explore experiences <ArrowUpRight size={16} />
                  </Link>
                )}
              </div>
            ) : (
              <div className="account-bookings-list">
                {filteredBookings.map(record => {
                  const meta = BOOKING_STATUS_META[record.status] ?? BOOKING_STATUS_META.pending
                  const price = formatBookingTotal(record)
                  const waMessage = `Hello Zenvora! I’m checking on my booking ${record.reference} for ${record.tourName} (${formatBookingDate(record.date)}, ${record.guests} ${record.guests === 1 ? 'person' : 'people'}).`

                  return (
                    <article key={record.id} className="account-booking-card">
                      <div className="account-booking-top">
                        <div className="account-booking-title-group">
                          <div className="account-booking-ref-row">
                            <span className="account-ref-code">{record.reference}</span>
                            <span className={`account-status-badge account-status-${meta.tone}`}>
                              <StatusIcon status={record.status} />
                              {meta.label}
                            </span>
                          </div>
                          <h3>
                            <Link to={`/tours/${record.tourId}`}>{record.tourName}</Link>
                          </h3>
                          <p className="account-booking-option">{record.optionLabel}</p>
                        </div>

                        <div className="account-booking-price">
                          <strong>{price.main}</strong>
                          <span>{price.sub}</span>
                        </div>
                      </div>

                      <div className="account-booking-meta">
                        <div className="account-meta-item">
                          <Calendar size={15} />
                          <span>{formatBookingDate(record.date)}</span>
                        </div>
                        <div className="account-meta-item">
                          <Users size={15} />
                          <span>{record.guests} {record.guests === 1 ? 'traveller' : 'travellers'}</span>
                        </div>
                        <div className="account-meta-item">
                          <MapPin size={15} />
                          <span>{record.optionLabel}</span>
                        </div>
                      </div>

                      <p className="account-status-note">{meta.description}</p>

                      {record.adminNote && (
                        <div className="account-team-message">
                          <MessageSquareText size={16} />
                          <div>
                            <strong>Message from Zenvora</strong>
                            <span>{record.adminNote}</span>
                          </div>
                        </div>
                      )}

                      {record.notes && (
                        <p className="account-guest-notes">
                          <strong>Your request note:</strong> {record.notes}
                        </p>
                      )}

                      <div className="account-booking-footer">
                        <span className="account-booking-date-stamp">
                          Requested on {formatTimestamp(record.createdAtMs)}
                        </span>
                        <div className="account-booking-actions">
                          <Link
                            to={`/tours/${record.tourId}`}
                            className="admin-btn-quiet"
                          >
                            View tour
                          </Link>
                          <a
                            href={whatsappLink(waMessage)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="button button-green"
                            style={{ minHeight: '38px', padding: '0 14px', fontSize: '13px' }}
                          >
                            <WhatsAppIcon size={15} /> Ask on WhatsApp
                          </a>
                        </div>
                      </div>
                    </article>
                  )
                })}
              </div>
            )}
          </section>
        )}

        {activeTab === 'profile' && (
          <form className="account-section-grid" onSubmit={handleSaveProfile}>
            <div className="account-card">
              <div className="account-card-head">
                <h2>Personal details</h2>
                <p>Used to auto-fill your name, WhatsApp number, and email on every new booking request.</p>
              </div>

              {profileLoading && <p style={{ fontSize: '13px', color: '#6b7268' }}>Syncing profile…</p>}

              {profileMessage && (
                <div
                  className={`auth-alert ${profileMessage.type === 'success' ? 'auth-alert-success' : 'auth-alert-error'}`}
                  role={profileMessage.type === 'error' ? 'alert' : 'status'}
                >
                  {profileMessage.type === 'success' ? <CheckCircle2 size={17} /> : <AlertCircle size={17} />}
                  <span>{profileMessage.text}</span>
                </div>
              )}

              <div className="account-form-grid">
                <label className="account-field">
                  Full name
                  <input
                    type="text"
                    required
                    maxLength={LIMITS.profileName}
                    placeholder="Your full name"
                    value={fullName}
                    onChange={event => setFullName(event.target.value)}
                  />
                </label>

                <label className="account-field">
                  Email address
                  <input
                    type="email"
                    readOnly
                    value={user.email ?? ''}
                  />
                  <span className="account-field-hint">Linked to your sign-in account.</span>
                </label>

                <label className="account-field">
                  WhatsApp / phone number
                  <input
                    type="tel"
                    maxLength={LIMITS.profilePhoneMax}
                    placeholder="+94 71 234 5678"
                    value={phone}
                    onChange={event => setPhone(event.target.value)}
                  />
                </label>

                <label className="account-field">
                  Country / nationality
                  <input
                    type="text"
                    maxLength={LIMITS.profileCountry}
                    placeholder="e.g., Sri Lanka, United Kingdom, Germany"
                    value={country}
                    onChange={event => setCountry(event.target.value)}
                  />
                </label>
              </div>
            </div>

            <div className="account-card">
              <div className="account-card-head">
                <h2>Travel & pickup preferences</h2>
                <p>Share your usual pickup area, hotel, and comfort needs so every itinerary feels personal from the first message.</p>
              </div>

              <div className="account-form-grid">
                <label className="account-field">
                  Preferred pickup area
                  <select
                    value={preferredPickupArea}
                    onChange={event => setPreferredPickupArea(event.target.value)}
                  >
                    <option value="">Choose your hotel area (optional)</option>
                    {PICKUP_LOCATION_GROUPS.map(group => (
                      <optgroup key={group.label} label={group.label}>
                        {group.options.map(area => (
                          <option key={area} value={area}>{area}</option>
                        ))}
                      </optgroup>
                    ))}
                    <option value={PICKUP_FLEXIBLE_OPTION}>{PICKUP_FLEXIBLE_OPTION}</option>
                  </select>
                  <span className="account-field-hint">
                    Any hotel along Galle Road (Colombo–Ahungalla) or near Kandy town.
                  </span>
                </label>

                <label className="account-field">
                  Default hotel or villa name
                  <input
                    type="text"
                    maxLength={LIMITS.profileHotel}
                    placeholder="e.g., Mount Lavinia Hotel, Cinnamon Bentota, Heritance Ahungalla, or Kandy Lake hotel"
                    value={defaultHotel}
                    onChange={event => setDefaultHotel(event.target.value)}
                  />
                </label>

                <label className="account-field">
                  Default number of travellers
                  <select
                    value={defaultGuests}
                    onChange={event => setDefaultGuests(Number(event.target.value))}
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8].map(n => (
                      <option key={n} value={n}>{n} {n === 1 ? 'person' : 'people'}</option>
                    ))}
                  </select>
                </label>

                <label className="account-field">
                  Preferred travel pace
                  <select
                    value={travelStyle}
                    onChange={event => setTravelStyle(event.target.value as TravelStyle)}
                  >
                    {TRAVEL_STYLES.map(style => (
                      <option key={style} value={style}>{style}</option>
                    ))}
                  </select>
                </label>

                <label className="account-field account-field-full">
                  Dietary preferences or allergies <span className="optional">(optional)</span>
                  <textarea
                    maxLength={LIMITS.profileNotes}
                    placeholder="Vegetarian, vegan, halal, nut allergy, no spicy food…"
                    value={dietaryNotes}
                    onChange={event => setDietaryNotes(event.target.value)}
                  />
                </label>

                <label className="account-field account-field-full">
                  Accessibility or comfort notes <span className="optional">(optional)</span>
                  <textarea
                    maxLength={LIMITS.profileNotes}
                    placeholder="Child seat needed, fewer stairs, extra photo stops, quiet pace…"
                    value={accessibilityNotes}
                    onChange={event => setAccessibilityNotes(event.target.value)}
                  />
                </label>
              </div>

              <div className="account-save-bar">
                <span className="account-field-hint">
                  Saved details auto-fill whenever you start a new booking request.
                </span>
                <button type="submit" className="button button-green" disabled={profileSaving}>
                  {profileSaving ? 'Saving…' : 'Save profile & preferences'}
                </button>
              </div>
            </div>
          </form>
        )}

        {activeTab === 'settings' && (
          <div className="account-section-grid">
            <form className="account-card" onSubmit={handleSaveSettings}>
              <div className="account-card-head">
                <h2>Communication & notifications</h2>
                <p>Choose how our local team should reach you regarding confirmations and new journeys.</p>
              </div>

              {settingsMessage && (
                <div
                  className={`auth-alert ${settingsMessage.type === 'success' ? 'auth-alert-success' : 'auth-alert-error'}`}
                  role={settingsMessage.type === 'error' ? 'alert' : 'status'}
                >
                  {settingsMessage.type === 'success' ? <CheckCircle2 size={17} /> : <AlertCircle size={17} />}
                  <span>{settingsMessage.text}</span>
                </div>
              )}

              <div className="account-field" style={{ marginBottom: '20px' }}>
                Preferred contact channel
                <div className="account-choice-grid" style={{ marginTop: '4px' }}>
                  {CONTACT_PREFERENCES.map(item => (
                    <button
                      key={item.value}
                      type="button"
                      className={`account-choice-card ${preferredContact === item.value ? 'is-active' : ''}`}
                      onClick={() => setPreferredContact(item.value)}
                      aria-pressed={preferredContact === item.value}
                    >
                      <strong>{item.label}</strong>
                      <span>{item.hint}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="account-toggle-list">
                <label className="account-toggle-row">
                  <div>
                    <strong>Booking status updates</strong>
                    <span>Notify me about confirmation updates, driver details, and pickup times.</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={notifyBookingUpdates}
                    onChange={event => setNotifyBookingUpdates(event.target.checked)}
                  />
                </label>

                <label className="account-toggle-row">
                  <div>
                    <strong>Seasonal itineraries & private offers</strong>
                    <span>Occasional notes about new Sri Lanka routes and seasonal escapes.</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={notifyOffers}
                    onChange={event => setNotifyOffers(event.target.checked)}
                  />
                </label>
              </div>

              <div className="account-save-bar">
                <span className="account-field-hint">Update these anytime.</span>
                <button type="submit" className="button button-green" disabled={settingsSaving}>
                  {settingsSaving ? 'Saving…' : 'Save settings'}
                </button>
              </div>
            </form>

            <div className="account-card">
              <div className="account-card-head">
                <h2>Account & security</h2>
                <p>Manage your sign-in verification and password options.</p>
              </div>

              {securityNotice && (
                <div
                  className={`auth-alert ${securityNotice.type === 'success' ? 'auth-alert-success' : 'auth-alert-error'}`}
                  role={securityNotice.type === 'error' ? 'alert' : 'status'}
                >
                  {securityNotice.type === 'success' ? <CheckCircle2 size={17} /> : <AlertCircle size={17} />}
                  <span>{securityNotice.text}</span>
                </div>
              )}

              <div className="account-security-row">
                <div>
                  <strong>Email verification</strong>
                  <p>
                    {user.emailVerified
                      ? `${user.email} is verified.`
                      : `${user.email} has not been verified yet.`}
                  </p>
                </div>
                {!user.emailVerified && (
                  <button type="button" className="admin-btn-quiet" onClick={handleResendVerification}>
                    <Mail size={15} /> Resend verification email
                  </button>
                )}
              </div>

              {isPasswordAccount && (
                <div className="account-security-row">
                  <div>
                    <strong>Password</strong>
                    <p>Send a secure password reset link to your email address.</p>
                  </div>
                  <button type="button" className="admin-btn-quiet" onClick={handlePasswordReset}>
                    <KeyRound size={15} /> Send reset link
                  </button>
                </div>
              )}

              <div className="account-security-row">
                <div>
                  <strong>Sign out</strong>
                  <p>Sign out of your Zenvora traveller account on this browser.</p>
                </div>
                <button type="button" className="admin-btn-quiet" onClick={() => void signOutUser()}>
                  <LogOut size={15} /> Sign out
                </button>
              </div>
            </div>

            <div className="account-card account-danger-card">
              <div className="account-card-head">
                <h2>Privacy & saved profile data</h2>
                <p>Remove your saved profile details and preferences from Zenvora and sign out. Past booking records submitted to our team are preserved for trip history.</p>
              </div>

              {!confirmDeleteOpen ? (
                <button
                  type="button"
                  className="account-danger-btn"
                  onClick={() => setConfirmDeleteOpen(true)}
                >
                  <Trash2 size={15} /> Delete saved profile data
                </button>
              ) : (
                <div className="account-danger-confirm" role="alertdialog" aria-label="Confirm profile deletion">
                  <span>Are you sure you want to delete your saved profile & preferences and sign out?</span>
                  <button
                    type="button"
                    className="account-danger-btn"
                    disabled={deletingProfile}
                    onClick={handleDeleteProfile}
                  >
                    {deletingProfile ? 'Removing…' : 'Yes, delete my profile'}
                  </button>
                  <button
                    type="button"
                    className="admin-btn-quiet"
                    disabled={deletingProfile}
                    onClick={() => setConfirmDeleteOpen(false)}
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </main>
  )
}

import { useState } from 'react'
import { CalendarDays, Mail, Phone, Search, Trash2, Users } from 'lucide-react'
import { deleteBooking, updateBookingStatus } from '../../lib/firestoreService'
import { formatDate } from '../../lib/booking'
import type { BookingRecord, BookingStatus } from '../../types'
import { WhatsAppIcon } from '../WhatsAppIcon'

interface Props {
  bookings: BookingRecord[]
  onChanged: () => Promise<void>
}

const STATUS_OPTIONS: BookingStatus[] = ['pending', 'confirmed', 'completed', 'cancelled']

function normalizeWaPhone(phone: string): string {
  return phone.replace(/[^\d]/g, '')
}

export function BookingManager({ bookings, onChanged }: Props) {
  const [statusFilter, setStatusFilter] = useState<'all' | BookingStatus>('all')
  const [searchTerm, setSearchTerm] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)

  const filtered = bookings.filter(item => {
    const matchesStatus = statusFilter === 'all' || item.status === statusFilter
    const q = searchTerm.trim().toLowerCase()
    const matchesSearch =
      !q ||
      item.reference.toLowerCase().includes(q) ||
      item.guestName.toLowerCase().includes(q) ||
      item.tourName.toLowerCase().includes(q) ||
      item.guestPhone.toLowerCase().includes(q)
    return matchesStatus && matchesSearch
  })

  async function handleStatusChange(record: BookingRecord, status: BookingStatus) {
    setBusyId(record.id)
    setError(null)
    try {
      const note = noteDrafts[record.id] ?? record.adminNote ?? ''
      await updateBookingStatus(record.id, status, note, {
        tourId: record.tourId,
        guestEmail: record.guestEmail,
      })
      await onChanged()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update booking status.')
    } finally {
      setBusyId(null)
    }
  }

  async function handleSaveNote(record: BookingRecord) {
    setBusyId(record.id)
    setError(null)
    try {
      await updateBookingStatus(
        record.id,
        record.status,
        noteDrafts[record.id] ?? record.adminNote ?? '',
        {
          tourId: record.tourId,
          guestEmail: record.guestEmail,
        }
      )
      await onChanged()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save note.')
    } finally {
      setBusyId(null)
    }
  }

  async function handleDelete(id: string) {
    setBusyId(id)
    setError(null)
    try {
      const target = bookings.find(item => item.id === id)
      await deleteBooking(
        id,
        target ? { tourId: target.tourId, guestEmail: target.guestEmail } : undefined
      )
      setConfirmDeleteId(null)
      await onChanged()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete booking.')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <section className="admin-section">
      <div className="admin-section-head">
        <div>
          <h2>Bookings</h2>
          <p>Review incoming tour requests submitted directly by travelers on Zenvora. Guests cannot re-book the same tour with an email until you mark their active booking Completed or Cancelled.</p>
        </div>
      </div>

      {error && <div className="admin-banner admin-banner-error" role="alert">{error}</div>}

      <div className="admin-toolbar">
        <div className="admin-segmented" role="group" aria-label="Filter bookings by status">
          {(['all', ...STATUS_OPTIONS] as const).map(status => (
            <button
              key={status}
              type="button"
              className={statusFilter === status ? 'is-active' : ''}
              onClick={() => setStatusFilter(status)}
            >
              {status === 'all' ? 'All' : status[0].toUpperCase() + status.slice(1)}
            </button>
          ))}
        </div>

        <label className="admin-search">
          <Search size={15} aria-hidden="true" />
          <input
            type="search"
            placeholder="Search name, ref, or tour…"
            value={searchTerm}
            onChange={event => setSearchTerm(event.target.value)}
          />
        </label>
      </div>

      {filtered.length === 0 ? (
        <div className="admin-empty">
          <p>{bookings.length === 0 ? 'No booking requests yet. Traveler bookings will appear here automatically.' : 'No bookings match your current filter.'}</p>
        </div>
      ) : (
        <div className="admin-booking-list">
          {filtered.map(record => {
            const waDigits = normalizeWaPhone(record.guestPhone)
            const waReply = `https://wa.me/${waDigits}?text=${encodeURIComponent(
              `Ayubowan ${record.guestName}! Regarding your Zenvora booking ${record.reference} for ${record.tourName} (${formatDate(record.date)}, ${record.guests} guests).`
            )}`
            const noteValue = noteDrafts[record.id] ?? record.adminNote ?? ''

            return (
              <article key={record.id} className="admin-booking-card">
                <div className="admin-booking-top">
                  <div>
                    <div className="admin-slide-meta">
                      <strong className="admin-ref">{record.reference}</strong>
                      <span aria-hidden="true">·</span>
                      <span className={`booking-status-label is-${record.status}`}>
                        {record.status[0].toUpperCase() + record.status.slice(1)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(record.createdAtMs))}</span>
                    </div>
                    <h3>{record.guestName}</h3>
                    <p className="admin-booking-tour">
                      {record.tourName} — {record.optionLabel}
                      {record.unitPrice !== null ? ` ($${record.unitPrice} USD)` : ''}
                    </p>
                  </div>

                  <div className="admin-booking-controls">
                    <select
                      aria-label={`Status for ${record.reference}`}
                      value={record.status}
                      disabled={busyId === record.id}
                      onChange={event => handleStatusChange(record, event.target.value as BookingStatus)}
                    >
                      {STATUS_OPTIONS.map(s => (
                        <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>
                      ))}
                    </select>
                    {waDigits.length >= 8 && (
                      <a
                        className="admin-wa-reply"
                        href={waReply}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <WhatsAppIcon size={15} /> Reply
                      </a>
                    )}
                    {confirmDeleteId === record.id ? (
                      <div className="admin-confirm-row">
                        <button
                          type="button"
                          className="admin-btn-danger"
                          disabled={busyId === record.id}
                          onClick={() => handleDelete(record.id)}
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          className="admin-btn-quiet"
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="admin-icon-btn admin-icon-danger"
                        aria-label={`Delete booking ${record.reference}`}
                        onClick={() => setConfirmDeleteId(record.id)}
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                </div>

                <div className="admin-booking-facts">
                  <span><CalendarDays size={14} /> {formatDate(record.date)}</span>
                  <span><Users size={14} /> {record.guests} {record.guests === 1 ? 'guest' : 'guests'}</span>
                  <span><Phone size={14} /> {record.guestPhone}</span>
                  {record.guestEmail && <span><Mail size={14} /> {record.guestEmail}</span>}
                </div>

                {record.notes && (
                  <p className="admin-booking-notes">Guest note: {record.notes}</p>
                )}

                <div className="admin-booking-note-row">
                  <input
                    type="text"
                    placeholder="Message for guest (pickup time, driver, confirmed total) — visible in My Bookings…"
                    value={noteValue}
                    onChange={event =>
                      setNoteDrafts(prev => ({ ...prev, [record.id]: event.target.value }))
                    }
                  />
                  <button
                    type="button"
                    className="admin-btn-quiet"
                    disabled={busyId === record.id}
                    onClick={() => handleSaveNote(record)}
                  >
                    Save note
                  </button>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}

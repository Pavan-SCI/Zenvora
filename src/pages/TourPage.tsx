import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, ChevronRight, Clock3, Eye, EyeOff, MapPin, Pencil, Trash2, Users } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { m } from 'motion/react'
import { useAdminMode } from '../contexts/AdminModeContext'
import { useSiteData } from '../contexts/SiteDataContext'
import { TourContent } from '../components/TourContent'
import { TourBookingPanel } from '../components/TourBookingPanel'
import { TourCard } from '../components/TourCard'
import { TourGallery } from '../components/TourGallery'
import { clampGuestCount, getTourGuestBounds } from '../lib/pricing'
import { NotFoundPage } from './NotFoundPage'
import type { BookingDetails, Tour } from '../types'

interface Props { booking: BookingDetails; onBookingChange: (patch: Partial<BookingDetails>) => void }

export default function TourPage(props: Props) {
  const { tourId } = useParams()
  const { tours: publicTours, loading } = useSiteData()
  const { editMode, adminTours } = useAdminMode()
  const tours = editMode && adminTours.length > 0 ? adminTours : publicTours
  const tour = tours.find(item => item.id === tourId)
  if (!tour && loading) {
    return <main id="main-content" className="page-loading container" role="status">Loading experience…</main>
  }
  return tour ? <TourDetails key={tour.id} tour={tour} allTours={tours} {...props} /> : <NotFoundPage />
}

function TourDetails({ tour, allTours, booking, onBookingChange }: Props & { tour: Tour; allTours: Tour[] }) {
  const headingRef = useRef<HTMLHeadingElement>(null)
  const navigate = useNavigate()
  const { editMode, busyKey, openEditTour, toggleTourActive, removeTour } = useAdminMode()
  const [confirmDelete, setConfirmDelete] = useState(false)
  const option = tour.options.find(item => item.id === booking.optionId) ?? tour.options[0]
  const { min: minGuests, max: maxGuests } = getTourGuestBounds(tour, option)
  const tourBooking = {
    ...booking,
    tourId: tour.id,
    optionId: option.id,
    guests: clampGuestCount(booking.guests, minGuests, maxGuests),
  }
  const isActive = tour.active ?? true
  const isBusy = busyKey === `tour:${tour.id}`

  useEffect(() => {
    onBookingChange({ tourId: tour.id })
    headingRef.current?.focus({ preventScroll: true })
  }, [tour.id, onBookingChange])

  return (
    <main id="main-content" className="tour-page">
      <div className="container">
        <div className="tour-page-topline">
          <Link className="tour-back-link" to="/#experiences"><ArrowLeft size={17} /> All experiences</Link>
          <nav className="tour-breadcrumbs" aria-label="Breadcrumb">
            <Link to="/">Home</Link><ChevronRight size={13} />
            <Link to="/#experiences">Experiences</Link><ChevronRight size={13} />
            <span aria-current="page">{tour.shortName}</span>
          </nav>
        </div>

        {editMode && (
          <div className="inline-admin-page-bar" role="toolbar" aria-label="Edit this tour">
            <span className="inline-admin-page-label">
              Editing tour
              {!isActive && <em className="inline-admin-hidden-chip">Hidden from guests</em>}
            </span>
            <div className="inline-admin-page-actions">
              <button type="button" className="inline-admin-btn is-light" onClick={() => openEditTour(tour)}>
                <Pencil size={13} /> Edit details
              </button>
              <button
                type="button"
                className="inline-admin-btn is-light"
                disabled={isBusy}
                onClick={() => void toggleTourActive(tour)}
              >
                {isActive ? <Eye size={13} /> : <EyeOff size={13} />}
                {isActive ? 'Hide tour' : 'Publish tour'}
              </button>
              {confirmDelete ? (
                <>
                  <button
                    type="button"
                    className="inline-admin-btn is-danger"
                    disabled={isBusy}
                    onClick={async () => {
                      await removeTour(tour.id)
                      navigate('/')
                    }}
                  >
                    Confirm delete
                  </button>
                  <button
                    type="button"
                    className="inline-admin-btn is-light"
                    onClick={() => setConfirmDelete(false)}
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="inline-admin-btn is-danger-outline"
                  disabled={isBusy}
                  onClick={() => setConfirmDelete(true)}
                >
                  <Trash2 size={13} /> Delete
                </button>
              )}
            </div>
          </div>
        )}

        <m.header className="tour-page-heading" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45 }}>
          <h1 ref={headingRef} tabIndex={-1}>{tour.name}</h1>
        </m.header>
        <TourGallery tour={tour} />
        <div className="tour-page-intro">
          <span className="eyebrow tour-page-category"><span className="eyebrow-line" /> {tour.category}</span>
          <p>{tour.description}</p>
          <div className="detail-facts">
            <span><Clock3 size={17} />{tour.duration}</span>
            <span><Users size={17} />{minGuests}–{maxGuests} guests (private)</span>
            <span><MapPin size={17} />{option.pickup}</span>
          </div>
        </div>
        <nav className="detail-anchor-nav" aria-label="Tour sections">
          <a href="#tour-overview">Overview</a>
          <a href="#tour-itinerary">Itinerary</a>
          <a href="#tour-inclusions">What’s included</a>
          <a href="#tour-before">Good to know</a>
          <a href="#tour-booking" className="tour-booking-shortcut">Book this tour <ArrowRight size={15} /></a>
        </nav>
        <div className="detail-layout">
          <TourContent tour={tour} option={option} />
          <TourBookingPanel tour={tour} option={option} booking={tourBooking} onBookingChange={onBookingChange} />
        </div>
        <section className="related-tours" aria-labelledby="related-tours-heading">
          <div className="section-heading">
            <div>
              <span className="eyebrow"><span className="eyebrow-line" /> A LITTLE MORE ISLAND INSPIRATION</span>
              <h2 id="related-tours-heading">Another day. Another adventure.</h2>
            </div>
            <Link to="/#experiences" className="text-link">All experiences <ArrowRight size={17} /></Link>
          </div>
          <div className="tours-grid">
            {allTours.filter(item => item.id !== tour.id).slice(0, 3).map((item, index) => (
              <TourCard key={item.id} tour={item} index={index} />
            ))}
          </div>
        </section>
      </div>
    </main>
  )
}

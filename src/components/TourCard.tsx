import { memo, useState } from 'react'
import { ArrowUpRight, Clock3, Eye, EyeOff, MapPin, Pencil, Trash2, Users } from 'lucide-react'
import { m } from 'motion/react'
import { Link } from 'react-router-dom'
import type { Tour } from '../types'
import { useAdminMode } from '../contexts/AdminModeContext'
import { getTourGuestBounds } from '../lib/pricing'
import { LIMITS } from '../lib/validation'
import { useCinematicMotion } from './CinematicMotion'

export const TourCard = memo(function TourCard({ tour, index }: { tour: Tour; index: number }) {
  const pricedOptions = tour.options.filter(item => item.price !== null)
  const option = pricedOptions.length > 0
    ? pricedOptions.reduce((min, cur) => ((cur.price ?? Infinity) < (min.price ?? Infinity) ? cur : min))
    : tour.options[0]
  const { enabled } = useCinematicMotion()
  const { editMode, busyKey, openEditTour, toggleTourActive, removeTour } = useAdminMode()
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [imgErrorSrc, setImgErrorSrc] = useState<string | null>(null)
  const imageLabel = tour.imageLabel || tour.location
  const isActive = tour.active ?? true
  const isBusy = busyKey === `tour:${tour.id}`
  const { min: minGuests, max: maxGuests } = getTourGuestBounds(tour, option)

  return (
    <m.article
      className={`tour-card${editMode && !isActive ? ' is-admin-hidden' : ''}`}
      data-card-reveal={tour.id}
      initial={enabled ? { opacity: 0, y: 34, scale: 0.965 } : false}
      animate={!enabled ? { opacity: 1, y: 0, scale: 1 } : undefined}
      whileInView={enabled ? { opacity: 1, y: 0, scale: 1 } : undefined}
      exit={{ opacity: 0, y: 12, scale: 0.98 }}
      viewport={{ once: false, amount: 'some', margin: '0px 0px -3% 0px' }}
      transition={{ duration: enabled ? 0.62 : 0, delay: enabled ? Math.min(index, 5) * 0.07 : 0, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className="tour-image-wrap">
        <Link className="tour-image-button" to={`/tours/${tour.id}`} aria-label={`View ${tour.name}`}>
          <div className="tour-photo-reveal" data-image-reveal="card">
            {imgErrorSrc !== tour.image ? (
              <img
                src={tour.image}
                alt={tour.imageAlt}
                width="760"
                height="570"
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                style={{ objectPosition: tour.imagePosition ?? '50% 50%' }}
                onError={() => setImgErrorSrc(tour.image)}
              />
            ) : (
              <div className="tour-photo-fallback" role="img" aria-label={tour.imageAlt}>
                <span>{tour.shortName}</span>
              </div>
            )}
          </div>
          <span className="tour-image-location">
            <MapPin size={13} /> {imageLabel}
          </span>
        </Link>

        {editMode && (
          <div className="inline-admin-card-bar" role="toolbar" aria-label={`Manage ${tour.shortName}`}>
            {!isActive && <span className="inline-admin-hidden-chip">Hidden</span>}
            <button
              type="button"
              className="inline-admin-btn"
              onClick={event => {
                event.preventDefault()
                event.stopPropagation()
                openEditTour(tour)
              }}
            >
              <Pencil size={13} /> Edit
            </button>
            <button
              type="button"
              className="inline-admin-icon-btn"
              aria-label={isActive ? `Hide ${tour.shortName}` : `Publish ${tour.shortName}`}
              disabled={isBusy}
              onClick={event => {
                event.preventDefault()
                event.stopPropagation()
                void toggleTourActive(tour)
              }}
            >
              {isActive ? <Eye size={13} /> : <EyeOff size={13} />}
            </button>
            {confirmDelete ? (
              <>
                <button
                  type="button"
                  className="inline-admin-btn is-danger"
                  disabled={isBusy}
                  onClick={event => {
                    event.preventDefault()
                    event.stopPropagation()
                    void removeTour(tour.id)
                  }}
                >
                  Confirm
                </button>
                <button
                  type="button"
                  className="inline-admin-btn"
                  onClick={event => {
                    event.preventDefault()
                    event.stopPropagation()
                    setConfirmDelete(false)
                  }}
                >
                  No
                </button>
              </>
            ) : (
              <button
                type="button"
                className="inline-admin-icon-btn is-danger"
                aria-label={`Delete ${tour.shortName}`}
                disabled={isBusy}
                onClick={event => {
                  event.preventDefault()
                  event.stopPropagation()
                  setConfirmDelete(true)
                }}
              >
                <Trash2 size={13} />
              </button>
            )}
          </div>
        )}
      </div>

      <div className="tour-card-content">
        <div className="tour-kicker">
          <span className="tour-category">{tour.category}</span>
          <span aria-hidden="true">·</span>
          <span className="tour-kicker-note">{tour.badge}</span>
        </div>

        <h3>
          <Link to={`/tours/${tour.id}`}>{tour.shortName}</Link>
        </h3>

        <p>{tour.description}</p>

        <div className="tour-meta">
          <span><Clock3 size={14} /> {tour.duration}</span>
          <span aria-hidden="true">·</span>
          <span><Users size={14} /> Private tour</span>
        </div>

        <div className="tour-card-footer">
          <div className="tour-price">
            {option && option.price !== null ? (
              <>
                <span className="price-prefix">From</span>
                <strong>${option.price}</strong>
                <span className="price-unit">
                  USD {option.priceUnit === 'person' ? '/ person' : '· starting'}
                </span>
              </>
            ) : (
              <>
                <strong className="quote-price">Custom quote</strong>
                <span className="price-unit">Tailored to your group</span>
              </>
            )}
          </div>
          <Link
            className="tour-details-button"
            to={`/tours/${tour.id}`}
            aria-label={`View details for ${tour.shortName}`}
          >
            <span>Explore tour</span>
            <ArrowUpRight size={15} />
          </Link>
        </div>

        <span className="pickup-note">
          Pickup: {tour.location}
          {(minGuests > 1 || maxGuests < LIMITS.bookingGuestsMax) ? ` · ${minGuests}–${maxGuests} guests` : ''}
        </span>
      </div>
    </m.article>
  )
})

import { useEffect, useState } from 'react'
import { Plus, Trash2, X } from 'lucide-react'
import { saveTour } from '../../lib/firestoreService'
import { ADMIN_PICKUP_SUGGESTIONS, PICKUP_COVERAGE_SHORT } from '../../lib/pickupLocations'
import { LIMITS, sanitizeLines } from '../../lib/validation'
import type { Tour, TourCategory, TourGalleryItem, TourItineraryItem, TourOption } from '../../types'
import { ImagePicker } from './ImagePicker'

interface TourDraft {
  id?: string
  name: string
  shortName: string
  category: TourCategory
  location: string
  imageLabel: string
  image: string
  imageAlt: string
  imagePosition: string
  gallery: TourGalleryItem[]
  badge: string
  duration: string
  durationNote: string
  description: string
  introduction: string
  highlightsText: string
  inclusionsText: string
  exclusionsText: string
  beforeYouGoText: string
  itinerary: TourItineraryItem[]
  options: TourOption[]
  getYourGuideUrl: string
  minGuests: number
  maxGuests: number
  order: number
  active: boolean
}

const TOUR_CATEGORIES: TourCategory[] = ['Culture & heritage', 'Hills & adventure', 'Nature & wildlife']

function createEmptyDraft(nextOrder: number): TourDraft {
  return {
    name: '',
    shortName: '',
    category: 'Culture & heritage',
    location: '',
    imageLabel: '',
    image: '/images/hero-ella.jpg',
    imageAlt: '',
    imagePosition: '60% 50%',
    gallery: [],
    badge: 'Private experience',
    duration: 'Full day',
    durationNote: 'Timing is agreed around your pickup point and chosen stops.',
    description: '',
    introduction: '',
    highlightsText: '',
    inclusionsText: 'Private air-conditioned transport\nEnglish-speaking driver\nHotel pickup and drop-off',
    exclusionsText: 'Attraction entrance tickets\nMeals and personal expenses',
    beforeYouGoText: 'Bring comfortable walking shoes, water, and sun protection.',
    itinerary: [{ title: 'Hotel pickup', description: 'Meet your local host and begin your private journey.' }],
    options: [
      {
        id: 'pickup-1',
        label: '',
        price: 50,
        priceUnit: 'person',
        description: '',
        pickup: '',
        minGuests: 1,
      },
    ],
    getYourGuideUrl: '',
    minGuests: 1,
    maxGuests: LIMITS.bookingGuestsMax,
    order: nextOrder,
    active: true,
  }
}

function tourToDraft(tour: Tour): TourDraft {
  const minGuests = Math.max(
    LIMITS.bookingGuestsMin,
    Math.min(LIMITS.bookingGuestsMax, tour.minGuests ?? tour.options[0]?.minGuests ?? 1)
  )
  const maxGuests = Math.max(
    minGuests,
    Math.min(LIMITS.bookingGuestsMax, tour.maxGuests ?? LIMITS.bookingGuestsMax)
  )
  return {
    id: tour.id,
    name: tour.name,
    shortName: tour.shortName,
    category: tour.category,
    location: tour.location,
    imageLabel: tour.imageLabel ?? tour.location,
    image: tour.image,
    imageAlt: tour.imageAlt,
    imagePosition: tour.imagePosition ?? '50% 50%',
    gallery: [...tour.gallery],
    badge: tour.badge,
    duration: tour.duration,
    durationNote: tour.durationNote,
    description: tour.description,
    introduction: tour.introduction,
    highlightsText: tour.highlights.join('\n'),
    inclusionsText: tour.inclusions.join('\n'),
    exclusionsText: tour.exclusions.join('\n'),
    beforeYouGoText: tour.beforeYouGo.join('\n'),
    itinerary: tour.itinerary.map(item => ({ ...item })),
    options: tour.options.map(opt => ({ ...opt })),
    getYourGuideUrl: tour.getYourGuideUrl ?? '',
    minGuests,
    maxGuests,
    order: tour.order ?? 0,
    active: tour.active ?? true,
  }
}

interface Props {
  tour: Tour | null
  nextOrder: number
  onClose: () => void
  onSaved: (savedId: string) => Promise<void>
  onOpenMediaSettings?: () => void
}

export function TourModal({ tour, nextOrder, onClose, onSaved, onOpenMediaSettings }: Props) {
  const isNew = tour === null
  const [editing, setEditing] = useState<TourDraft>(() => (tour ? tourToDraft(tour) : createEmptyDraft(nextOrder)))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, saving])

  async function handleSave(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    if (!editing.name.trim() || !editing.shortName.trim() || !editing.description.trim() || !editing.introduction.trim()) {
      setError('Please complete the tour title, card title, short summary, and full introduction.')
      return
    }
    const minGuests = Math.max(LIMITS.bookingGuestsMin, Math.min(LIMITS.bookingGuestsMax, Math.round(editing.minGuests || 1)))
    const maxGuests = Math.max(LIMITS.bookingGuestsMin, Math.min(LIMITS.bookingGuestsMax, Math.round(editing.maxGuests || LIMITS.bookingGuestsMax)))
    if (maxGuests < minGuests) {
      setError('Maximum passengers must be greater than or equal to minimum passengers.')
      return
    }
    const cleanedOptions = editing.options
      .map((opt, idx) => ({
        ...opt,
        id: opt.id || `pickup-${idx + 1}`,
        label: opt.label.trim(),
        pickup: opt.label.trim(),
        minGuests,
      }))
      .filter(opt => opt.label.length > 0)
    if (!cleanedOptions.length) {
      setError('Add at least one pickup location.')
      return
    }
    setSaving(true)
    try {
      const gallery = editing.gallery.length > 0
        ? editing.gallery
        : [{ src: editing.image, alt: editing.imageAlt || editing.name, caption: editing.shortName }]
      const savedId = await saveTour(
        {
          id: editing.id,
          name: editing.name,
          shortName: editing.shortName,
          category: editing.category,
          location: editing.location,
          imageLabel: editing.imageLabel,
          image: editing.image,
          imageAlt: editing.imageAlt || editing.name,
          imagePosition: editing.imagePosition,
          gallery,
          badge: editing.badge,
          duration: editing.duration,
          durationNote: editing.durationNote,
          description: editing.description,
          introduction: editing.introduction,
          highlights: sanitizeLines(editing.highlightsText, LIMITS.highlightsMax),
          itinerary: editing.itinerary.filter(item => item.title.trim()),
          inclusions: sanitizeLines(editing.inclusionsText, LIMITS.listMax),
          exclusions: sanitizeLines(editing.exclusionsText, LIMITS.listMax),
          beforeYouGo: sanitizeLines(editing.beforeYouGoText, LIMITS.listMax),
          options: cleanedOptions,
          getYourGuideUrl: editing.getYourGuideUrl.trim() || undefined,
          minGuests,
          maxGuests,
          order: editing.order,
          active: editing.active,
        },
        isNew
      )
      await onSaved(savedId)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save tour.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="admin-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tour-modal-title"
      onClick={event => {
        if (event.target === event.currentTarget && !saving) onClose()
      }}
    >
      <div className="admin-modal admin-modal-wide">
        <header className="admin-modal-head">
          <h3 id="tour-modal-title">{isNew ? 'Add new tour' : `Edit ${editing.shortName}`}</h3>
          <button type="button" className="admin-icon-btn" aria-label="Close modal" onClick={onClose}>
            <X size={18} />
          </button>
        </header>

        <form className="admin-modal-form" onSubmit={handleSave}>
          {error && <div className="admin-banner admin-banner-error" role="alert" style={{ marginTop: 0 }}>{error}</div>}

          <div className="admin-form-grid-2">
            <div className="admin-field">
              <label htmlFor="tour-short">Card title</label>
              <input
                id="tour-short"
                type="text"
                required
                maxLength={LIMITS.tourShortName}
                placeholder="Sigiriya & Dambulla"
                value={editing.shortName}
                onChange={event => setEditing({ ...editing, shortName: event.target.value })}
              />
            </div>
            <div className="admin-field">
              <label htmlFor="tour-category">Category</label>
              <select
                id="tour-category"
                value={editing.category}
                onChange={event => setEditing({ ...editing, category: event.target.value as TourCategory })}
              >
                {TOUR_CATEGORIES.map(cat => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="admin-field">
            <label htmlFor="tour-full-name">Full tour headline</label>
            <input
              id="tour-full-name"
              type="text"
              required
              maxLength={LIMITS.tourName}
              placeholder="Sigiriya: Lion Rock & Ancient Cave Temples"
              value={editing.name}
              onChange={event => setEditing({ ...editing, name: event.target.value })}
            />
          </div>

          <div className="admin-form-grid-3">
            <div className="admin-field">
              <label htmlFor="tour-location">Pickup area</label>
              <input
                id="tour-location"
                type="text"
                required
                maxLength={LIMITS.tourLocation}
                placeholder="Kandy · Colombo"
                value={editing.location}
                onChange={event => setEditing({ ...editing, location: event.target.value })}
              />
            </div>
            <div className="admin-field">
              <label htmlFor="tour-duration">Duration</label>
              <input
                id="tour-duration"
                type="text"
                required
                maxLength={LIMITS.tourDuration}
                placeholder="Full day"
                value={editing.duration}
                onChange={event => setEditing({ ...editing, duration: event.target.value })}
              />
            </div>
            <div className="admin-field">
              <label htmlFor="tour-badge">Short editorial label</label>
              <input
                id="tour-badge"
                type="text"
                required
                maxLength={LIMITS.tourBadge}
                placeholder="Heritage favourite"
                value={editing.badge}
                onChange={event => setEditing({ ...editing, badge: event.target.value })}
              />
            </div>
          </div>

          <ImagePicker
            label="Primary cover photograph"
            slot="tour-cover"
            value={editing.image}
            position={editing.imagePosition}
            coverOverlayLabel={editing.imageLabel || editing.location || editing.shortName}
            onChange={(url, suggestedPosition) =>
              setEditing(prev => {
                const syncFirstGallery =
                  prev.gallery.length > 0 && prev.gallery[0].src === prev.image
                const nextGallery = syncFirstGallery
                  ? prev.gallery.map((g, i) => (i === 0 ? { ...g, src: url } : g))
                  : prev.gallery
                return {
                  ...prev,
                  image: url,
                  imagePosition: suggestedPosition ?? prev.imagePosition,
                  gallery: nextGallery,
                }
              })
            }
            onPositionChange={pos => setEditing(prev => ({ ...prev, imagePosition: pos }))}
            onOpenMediaSettings={onOpenMediaSettings}
          />

          <div className="admin-sub-block">
            <div className="admin-field-row">
              <h4>Tour gallery photos ({editing.gallery.length}/{LIMITS.galleryMax})</h4>
              <button
                type="button"
                className="admin-link-btn"
                disabled={editing.gallery.length >= LIMITS.galleryMax}
                onClick={() =>
                  setEditing(prev => ({
                    ...prev,
                    gallery: [
                      ...prev.gallery,
                      { src: '', alt: prev.shortName || prev.name || 'Tour photo', caption: '' },
                    ],
                  }))
                }
              >
                <Plus size={14} /> Add gallery photo
              </button>
            </div>
            {editing.gallery.length === 0 ? (
              <p className="media-helper-text">
                Leave empty to use the cover photograph, or add extra photos (recommended 1600 × 1000 px landscape, crisp JPG/WebP/PNG).
              </p>
            ) : (
              editing.gallery.map((item, idx) => (
                <div key={idx} className="admin-nested-row media-gallery-row">
                  <div className="admin-field-row">
                    <strong>Gallery photo {idx + 1}</strong>
                    <button
                      type="button"
                      className="admin-icon-btn admin-icon-danger"
                      aria-label={`Remove gallery photo ${idx + 1}`}
                      onClick={() =>
                        setEditing(prev => ({
                          ...prev,
                          gallery: prev.gallery.filter((_, i) => i !== idx),
                        }))
                      }
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                  <div className="media-gallery-row-body">
                    {item.src ? (
                      <div className="media-gallery-row-thumb">
                        <img src={item.src} alt={item.alt || 'Gallery thumbnail'} referrerPolicy="no-referrer" />
                      </div>
                    ) : (
                      <div className="media-gallery-row-thumb is-empty">No photo</div>
                    )}
                    <div className="media-gallery-row-fields">
                      <ImagePicker
                        label="Photo source"
                        slot="tour-gallery"
                        value={item.src}
                        compact
                        onOpenMediaSettings={onOpenMediaSettings}
                        onChange={url =>
                          setEditing(prev => {
                            const next = [...prev.gallery]
                            next[idx] = { ...item, src: url }
                            return { ...prev, gallery: next }
                          })
                        }
                      />
                      <div className="admin-form-grid-2">
                        <input
                          type="text"
                          maxLength={LIMITS.slideCaption}
                          placeholder="Short caption (optional)"
                          value={item.caption}
                          onChange={event =>
                            setEditing(prev => {
                              const next = [...prev.gallery]
                              next[idx] = { ...item, caption: event.target.value }
                              return { ...prev, gallery: next }
                            })
                          }
                        />
                        <input
                          type="text"
                          maxLength={LIMITS.slideAlt}
                          placeholder="Alt text description"
                          value={item.alt}
                          onChange={event =>
                            setEditing(prev => {
                              const next = [...prev.gallery]
                              next[idx] = { ...item, alt: event.target.value }
                              return { ...prev, gallery: next }
                            })
                          }
                        />
                      </div>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="admin-form-grid-2">
            <div className="admin-field">
              <label htmlFor="tour-img-label">Photo overlay location text</label>
              <input
                id="tour-img-label"
                type="text"
                maxLength={LIMITS.tourImageLabel}
                placeholder="Kandy & Peradeniya"
                value={editing.imageLabel}
                onChange={event => setEditing({ ...editing, imageLabel: event.target.value })}
              />
            </div>
            <div className="admin-field">
              <label htmlFor="tour-img-alt">Image alt text</label>
              <input
                id="tour-img-alt"
                type="text"
                required
                maxLength={LIMITS.slideAlt}
                placeholder="Describe the cover photograph"
                value={editing.imageAlt}
                onChange={event => setEditing({ ...editing, imageAlt: event.target.value })}
              />
            </div>
          </div>

          <div className="admin-field">
            <label htmlFor="tour-desc">Short card description</label>
            <textarea
              id="tour-desc"
              rows={2}
              required
              maxLength={LIMITS.tourDescription}
              value={editing.description}
              onChange={event => setEditing({ ...editing, description: event.target.value })}
            />
          </div>

          <div className="admin-field">
            <label htmlFor="tour-intro">Full tour introduction</label>
            <textarea
              id="tour-intro"
              rows={3}
              required
              maxLength={LIMITS.tourIntroduction}
              value={editing.introduction}
              onChange={event => setEditing({ ...editing, introduction: event.target.value })}
            />
          </div>

          <div className="admin-form-grid-2">
            <div className="admin-field">
              <label htmlFor="tour-min-guests">Minimum passengers (1–{LIMITS.bookingGuestsMax})</label>
              <input
                id="tour-min-guests"
                type="number"
                required
                min={LIMITS.bookingGuestsMin}
                max={LIMITS.bookingGuestsMax}
                value={editing.minGuests}
                onChange={event => {
                  const raw = Number(event.target.value)
                  const nextMin = Number.isNaN(raw)
                    ? LIMITS.bookingGuestsMin
                    : Math.max(LIMITS.bookingGuestsMin, Math.min(LIMITS.bookingGuestsMax, Math.round(raw)))
                  setEditing(prev => ({
                    ...prev,
                    minGuests: nextMin,
                    maxGuests: Math.max(nextMin, prev.maxGuests),
                  }))
                }}
              />
            </div>
            <div className="admin-field">
              <label htmlFor="tour-max-guests">Maximum passengers (up to {LIMITS.bookingGuestsMax})</label>
              <input
                id="tour-max-guests"
                type="number"
                required
                min={editing.minGuests}
                max={LIMITS.bookingGuestsMax}
                value={editing.maxGuests}
                onChange={event => {
                  const raw = Number(event.target.value)
                  const nextMax = Number.isNaN(raw)
                    ? editing.minGuests
                    : Math.max(editing.minGuests, Math.min(LIMITS.bookingGuestsMax, Math.round(raw)))
                  setEditing(prev => ({
                    ...prev,
                    maxGuests: nextMax,
                  }))
                }}
              />
            </div>
          </div>

          <div className="admin-sub-block">
            <div className="admin-field-row">
              <h4>Pickup locations &amp; per-person prices</h4>
              <button
                type="button"
                className="admin-link-btn"
                onClick={() =>
                  setEditing({
                    ...editing,
                    options: [
                      ...editing.options,
                      {
                        id: `pickup-${Date.now().toString(36)}-${editing.options.length + 1}`,
                        label: '',
                        price: null,
                        priceUnit: 'person',
                        description: '',
                        pickup: '',
                        minGuests: editing.minGuests,
                      },
                    ],
                  })
                }
              >
                <Plus size={14} /> Add pickup location
              </button>
            </div>
            <p className="admin-field-hint" style={{ margin: '0 0 10px' }}>
              {PICKUP_COVERAGE_SHORT} Click any field to pick a suggested town or type your own label.
            </p>
            <datalist id="zenvora-pickup-suggestions">
              {ADMIN_PICKUP_SUGGESTIONS.map(item => (
                <option key={item} value={item} />
              ))}
            </datalist>

            {editing.options.map((opt, idx) => (
              <div key={opt.id || idx} className="admin-nested-row">
                <div className="admin-form-grid-2">
                  <input
                    type="text"
                    required
                    list="zenvora-pickup-suggestions"
                    maxLength={120}
                    placeholder="Pickup location (e.g. From Bentota or Kandy Lake)"
                    aria-label={`Pickup location ${idx + 1}`}
                    value={opt.label}
                    onChange={event => {
                      const next = [...editing.options]
                      next[idx] = { ...opt, label: event.target.value, pickup: event.target.value }
                      setEditing({ ...editing, options: next })
                    }}
                  />
                  <div className="admin-inline-split">
                    <input
                      type="number"
                      min={0}
                      step="any"
                      placeholder="Per-person price (USD)"
                      aria-label={`Per-person price for pickup location ${idx + 1}`}
                      value={opt.price === null ? '' : opt.price}
                      onChange={event => {
                        const next = [...editing.options]
                        next[idx] = {
                          ...opt,
                          price: event.target.value === '' ? null : Number(event.target.value),
                        }
                        setEditing({ ...editing, options: next })
                      }}
                    />
                    {editing.options.length > 1 && (
                      <button
                        type="button"
                        className="admin-icon-btn admin-icon-danger"
                        aria-label="Remove pickup location"
                        onClick={() =>
                          setEditing({
                            ...editing,
                            options: editing.options.filter((_, i) => i !== idx),
                          })
                        }
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="admin-form-grid-2">
            <div className="admin-field">
              <label htmlFor="tour-highlights">Highlights (one per line)</label>
              <textarea
                id="tour-highlights"
                rows={4}
                value={editing.highlightsText}
                onChange={event => setEditing({ ...editing, highlightsText: event.target.value })}
              />
            </div>
            <div className="admin-field">
              <label htmlFor="tour-inclusions">What’s included (one per line)</label>
              <textarea
                id="tour-inclusions"
                rows={4}
                value={editing.inclusionsText}
                onChange={event => setEditing({ ...editing, inclusionsText: event.target.value })}
              />
            </div>
          </div>

          <div className="admin-form-grid-2">
            <div className="admin-field">
              <label htmlFor="tour-exclusions">Not included (one per line)</label>
              <textarea
                id="tour-exclusions"
                rows={3}
                value={editing.exclusionsText}
                onChange={event => setEditing({ ...editing, exclusionsText: event.target.value })}
              />
            </div>
            <div className="admin-field">
              <label htmlFor="tour-before">Good to know (one per line)</label>
              <textarea
                id="tour-before"
                rows={3}
                value={editing.beforeYouGoText}
                onChange={event => setEditing({ ...editing, beforeYouGoText: event.target.value })}
              />
            </div>
          </div>

          <div className="admin-sub-block">
            <div className="admin-field-row">
              <h4>Itinerary stops</h4>
              <button
                type="button"
                className="admin-link-btn"
                disabled={editing.itinerary.length >= LIMITS.itineraryMax}
                onClick={() =>
                  setEditing({
                    ...editing,
                    itinerary: [...editing.itinerary, { title: '', description: '' }],
                  })
                }
              >
                <Plus size={14} /> Add stop
              </button>
            </div>
            {editing.itinerary.map((stop, idx) => (
              <div key={idx} className="admin-nested-row">
                <div className="admin-inline-split">
                  <input
                    type="text"
                    placeholder={`Stop ${idx + 1} title`}
                    value={stop.title}
                    onChange={event => {
                      const next = [...editing.itinerary]
                      next[idx] = { ...stop, title: event.target.value }
                      setEditing({ ...editing, itinerary: next })
                    }}
                  />
                  <button
                    type="button"
                    className="admin-icon-btn admin-icon-danger"
                    aria-label="Remove stop"
                    onClick={() =>
                      setEditing({
                        ...editing,
                        itinerary: editing.itinerary.filter((_, i) => i !== idx),
                      })
                    }
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
                <input
                  style={{ marginTop: '8px' }}
                  type="text"
                  placeholder="Short description of this stop"
                  value={stop.description}
                  onChange={event => {
                    const next = [...editing.itinerary]
                    next[idx] = { ...stop, description: event.target.value }
                    setEditing({ ...editing, itinerary: next })
                  }}
                />
              </div>
            ))}
          </div>

          <div className="admin-form-grid-2">
            <div className="admin-field">
              <label htmlFor="tour-order">Display order</label>
              <input
                id="tour-order"
                type="number"
                min={0}
                max={LIMITS.orderMax}
                value={editing.order}
                onChange={event => setEditing({ ...editing, order: Number(event.target.value) })}
              />
            </div>
            <div className="admin-field">
              <label htmlFor="tour-gyg">GetYourGuide URL (optional)</label>
              <input
                id="tour-gyg"
                type="text"
                placeholder="https://www.getyourguide.com/..."
                value={editing.getYourGuideUrl}
                onChange={event => setEditing({ ...editing, getYourGuideUrl: event.target.value })}
              />
            </div>
          </div>

          <label className="admin-checkbox-row">
            <input
              type="checkbox"
              checked={editing.active}
              onChange={event => setEditing({ ...editing, active: event.target.checked })}
            />
            <span>Published and visible to travelers</span>
          </label>

          <footer className="admin-modal-foot">
            <button type="button" className="admin-btn-quiet" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="button button-green" disabled={saving}>
              {saving ? 'Saving…' : isNew ? 'Create tour' : 'Save tour'}
            </button>
          </footer>
        </form>
      </div>
    </div>
  )
}

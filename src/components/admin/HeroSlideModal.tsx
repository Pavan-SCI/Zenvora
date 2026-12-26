import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { saveHeroSlide } from '../../lib/firestoreService'
import { LIMITS } from '../../lib/validation'
import type { HeroSlide } from '../../types'
import { ImagePicker } from './ImagePicker'

interface SlideDraft {
  id?: string
  name: string
  location: string
  caption: string
  alt: string
  imageUrl: string
  position: string
  order: number
  active: boolean
}

function createDraft(slide: HeroSlide | null, nextOrder: number): SlideDraft {
  if (slide) return { ...slide }
  return {
    name: '',
    location: '',
    caption: '',
    alt: '',
    imageUrl: '/images/hero-ella.jpg',
    position: '60% 50%',
    order: nextOrder,
    active: true,
  }
}

interface Props {
  slide: HeroSlide | null
  nextOrder: number
  onClose: () => void
  onSaved: () => Promise<void>
  onOpenMediaSettings?: () => void
}

export function HeroSlideModal({ slide, nextOrder, onClose, onSaved, onOpenMediaSettings }: Props) {
  const isNew = slide === null
  const [editing, setEditing] = useState<SlideDraft>(() => createDraft(slide, nextOrder))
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
    if (!editing.name.trim() || !editing.location.trim() || !editing.caption.trim() || !editing.alt.trim()) {
      setError('Please fill in the destination name, location label, caption, and alt text.')
      return
    }
    setSaving(true)
    try {
      await saveHeroSlide(editing, isNew)
      await onSaved()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save hero slide.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="admin-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="slide-modal-title"
      onClick={event => {
        if (event.target === event.currentTarget && !saving) onClose()
      }}
    >
      <div className="admin-modal">
        <header className="admin-modal-head">
          <h3 id="slide-modal-title">{isNew ? 'Add hero photo' : `Edit ${editing.name}`}</h3>
          <button type="button" className="admin-icon-btn" aria-label="Close modal" onClick={onClose}>
            <X size={18} />
          </button>
        </header>

        <form className="admin-modal-form" onSubmit={handleSave}>
          {error && <div className="admin-banner admin-banner-error" role="alert" style={{ marginTop: 0 }}>{error}</div>}

          <ImagePicker
            label="Photograph"
            slot="hero"
            value={editing.imageUrl}
            position={editing.position}
            onChange={(url, suggestedPosition) =>
              setEditing(prev => ({ ...prev, imageUrl: url, position: suggestedPosition ?? prev.position }))
            }
            onPositionChange={pos => setEditing(prev => ({ ...prev, position: pos }))}
            onOpenMediaSettings={onOpenMediaSettings}
          />

          <div className="admin-form-grid-2">
            <div className="admin-field">
              <label htmlFor="slide-name">Destination name</label>
              <input
                id="slide-name"
                type="text"
                required
                maxLength={LIMITS.slideName}
                placeholder="Ella"
                value={editing.name}
                onChange={event => setEditing({ ...editing, name: event.target.value })}
              />
            </div>
            <div className="admin-field">
              <label htmlFor="slide-location">Location label</label>
              <input
                id="slide-location"
                type="text"
                required
                maxLength={LIMITS.slideLocation}
                placeholder="ELLA, SRI LANKA"
                value={editing.location}
                onChange={event => setEditing({ ...editing, location: event.target.value })}
              />
            </div>
          </div>

          <div className="admin-field">
            <label htmlFor="slide-caption">Hero caption</label>
            <input
              id="slide-caption"
              type="text"
              required
              maxLength={LIMITS.slideCaption}
              placeholder="Nine Arch Bridge at sunrise"
              value={editing.caption}
              onChange={event => setEditing({ ...editing, caption: event.target.value })}
            />
          </div>

          <div className="admin-field">
            <label htmlFor="slide-alt">Accessibility description (alt text)</label>
            <textarea
              id="slide-alt"
              rows={2}
              required
              maxLength={LIMITS.slideAlt}
              placeholder="Describe what appears in the photograph"
              value={editing.alt}
              onChange={event => setEditing({ ...editing, alt: event.target.value })}
            />
          </div>

          <div className="admin-form-grid-2">
            <div className="admin-field">
              <label htmlFor="slide-position">Focal point (CSS object-position)</label>
              <input
                id="slide-position"
                type="text"
                maxLength={LIMITS.position}
                placeholder="64% 52%"
                value={editing.position}
                onChange={event => setEditing({ ...editing, position: event.target.value })}
              />
            </div>
            <div className="admin-field">
              <label htmlFor="slide-order">Sort order</label>
              <input
                id="slide-order"
                type="number"
                min={0}
                max={LIMITS.orderMax}
                value={editing.order}
                onChange={event => setEditing({ ...editing, order: Number(event.target.value) })}
              />
            </div>
          </div>

          <label className="admin-checkbox-row">
            <input
              type="checkbox"
              checked={editing.active}
              onChange={event => setEditing({ ...editing, active: event.target.checked })}
            />
            <span>Show this photo on the live homepage</span>
          </label>

          <footer className="admin-modal-foot">
            <button type="button" className="admin-btn-quiet" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="button button-green" disabled={saving}>
              {saving ? 'Saving…' : isNew ? 'Add photo' : 'Save changes'}
            </button>
          </footer>
        </form>
      </div>
    </div>
  )
}

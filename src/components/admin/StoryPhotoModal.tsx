import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { saveSiteMediaSettings } from '../../lib/firestoreService'
import { saveLocalStoryImage } from '../../lib/mediaService'
import { LIMITS } from '../../lib/validation'
import { ImagePicker } from './ImagePicker'

interface Props {
  initialUrl: string
  initialAlt: string
  onClose: () => void
  onSaved: (url: string, alt: string, syncedToCloud: boolean) => Promise<void>
  onOpenMediaSettings: () => void
}

export function StoryPhotoModal({
  initialUrl,
  initialAlt,
  onClose,
  onSaved,
  onOpenMediaSettings,
}: Props) {
  const [imageUrl, setImageUrl] = useState(initialUrl)
  const [alt, setAlt] = useState(initialAlt)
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
    if (!imageUrl.trim()) {
      setError('Please upload or choose a photo first.')
      return
    }
    setSaving(true)
    const cleanAlt = alt.trim() || 'Coconut palms along the warm Sri Lankan coastline'
    try {
      saveLocalStoryImage(imageUrl.trim(), cleanAlt)
      let syncedToCloud = true
      try {
        await saveSiteMediaSettings({ storyImageUrl: imageUrl.trim(), storyImageAlt: cleanAlt })
      } catch {
        // Keep local copy even if Firestore rules haven't added siteSettings yet.
        syncedToCloud = false
      }
      await onSaved(imageUrl.trim(), cleanAlt, syncedToCloud)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save story photo.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="admin-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="story-photo-title"
      onClick={event => {
        if (event.target === event.currentTarget && !saving) onClose()
      }}
    >
      <div className="admin-modal">
        <header className="admin-modal-head">
          <h3 id="story-photo-title">Edit “Our Story” photo</h3>
          <button type="button" className="admin-icon-btn" aria-label="Close modal" onClick={onClose}>
            <X size={18} />
          </button>
        </header>

        <form className="admin-modal-form" onSubmit={handleSave}>
          {error && <div className="admin-banner admin-banner-error" role="alert" style={{ marginTop: 0 }}>{error}</div>}

          <ImagePicker
            label="Story photograph"
            slot="story"
            value={imageUrl}
            onChange={url => setImageUrl(url)}
            onOpenMediaSettings={onOpenMediaSettings}
          />

          <div className="admin-field">
            <label htmlFor="story-photo-alt">Accessibility description (alt text)</label>
            <input
              id="story-photo-alt"
              type="text"
              maxLength={LIMITS.slideAlt}
              placeholder="Coconut palms along the warm Sri Lankan coastline"
              value={alt}
              onChange={event => setAlt(event.target.value)}
            />
          </div>

          <footer className="admin-modal-foot">
            <button type="button" className="admin-btn-quiet" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="button button-green" disabled={saving}>
              {saving ? 'Saving…' : 'Save photo'}
            </button>
          </footer>
        </form>
      </div>
    </div>
  )
}

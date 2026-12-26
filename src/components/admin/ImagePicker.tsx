import { useEffect, useId, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Cloud,
  Crosshair,
  Download,
  Image as ImageIcon,
  Link2,
  Loader2,
  MapPin,
  Maximize2,
  Minimize2,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import {
  computeClientResizePlan,
  optimizeImageFileForSlot,
  readImageDimensionsFromFile,
  suggestFitMode,
} from '../../lib/clientImageOptimizer'
import type { ImageFitMode } from '../../lib/clientImageOptimizer'
import { CURATED_IMAGES } from '../../lib/defaults'
import {
  COVER_FRAMING_PRESETS,
  evaluateImageDimensions,
  formatObjectPosition,
  IMAGE_SLOT_SPECS,
  parseObjectPosition,
} from '../../lib/imageGuidance'
import type { ImageDimensionFeedback, ImageSlotKind } from '../../lib/imageGuidance'
import { validateImageUploadMeta } from '../../lib/imageValidation'
import {
  CLOUDINARY_UPDATED_EVENT,
  formatBytes,
  getCloudinaryConfig,
  isCloudinaryConfigured,
  readMediaLibrary,
  removeFromMediaLibrary,
  saveCloudinaryConfig,
  uploadToCloudinary,
} from '../../lib/mediaService'
import type { MediaItem } from '../../lib/mediaService'
import { isValidImageSrc } from '../../lib/validation'

type PickerTab = 'upload' | 'library' | 'url'

interface StagedUpload {
  file: File
  previewUrl: string
  width: number
  height: number
  fitMode: ImageFitMode
  focalPosition: string
}

interface Props {
  label: string
  value: string
  slot?: ImageSlotKind
  position?: string
  coverOverlayLabel?: string
  onChange: (url: string, suggestedPosition?: string) => void
  onPositionChange?: (position: string) => void
  onOpenMediaSettings?: () => void
  compact?: boolean
}

export function ImagePicker({
  label,
  value,
  slot = 'tour-cover',
  position = '50% 50%',
  coverOverlayLabel,
  onChange,
  onPositionChange,
  compact = false,
}: Props) {
  const inputId = useId()
  const fileInputId = useId()
  const spec = IMAGE_SLOT_SPECS[slot]

  const [tab, setTab] = useState<PickerTab>('upload')
  const [cloudinaryReady, setCloudinaryReady] = useState(() => isCloudinaryConfigured())
  const [setupOpen, setSetupOpen] = useState(false)
  const [cloudName, setCloudName] = useState(() => getCloudinaryConfig().cloudName)
  const [uploadPreset, setUploadPreset] = useState(() => getCloudinaryConfig().uploadPreset)
  const [libraryItems, setLibraryItems] = useState<MediaItem[]>(() => readMediaLibrary())
  const [uploading, setUploading] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [staged, setStaged] = useState<StagedUpload | null>(null)
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'error'; text: string } | null>(null)
  const [previewFeedback, setPreviewFeedback] = useState<ImageDimensionFeedback | null>(null)
  const [previewLoadError, setPreviewLoadError] = useState(false)

  useEffect(() => {
    const syncConfig = () => {
      const cfg = getCloudinaryConfig()
      setCloudName(cfg.cloudName)
      setUploadPreset(cfg.uploadPreset)
      const ok = isCloudinaryConfigured(cfg)
      setCloudinaryReady(ok)
      if (ok) setSetupOpen(false)
    }
    window.addEventListener(CLOUDINARY_UPDATED_EVENT, syncConfig)
    return () => window.removeEventListener(CLOUDINARY_UPDATED_EVENT, syncConfig)
  }, [])

  useEffect(() => {
    setPreviewFeedback(null)
    setPreviewLoadError(false)
  }, [value])

  useEffect(() => {
    const url = staged?.previewUrl
    return () => {
      if (url) URL.revokeObjectURL(url)
    }
  }, [staged?.previewUrl])

  const stagedPlan = useMemo(() => {
    if (!staged) return null
    const focal = parseObjectPosition(staged.focalPosition)
    return computeClientResizePlan({
      srcWidth: staged.width,
      srcHeight: staged.height,
      slot,
      fitMode: staged.fitMode,
      focalX: focal.x,
      focalY: focal.y,
    })
  }, [staged, slot])

  const valid = isValidImageSrc(value)
  const isCloudinaryUrl = value.startsWith('https://res.cloudinary.com/')
  const parsedPos = parseObjectPosition(position)
  const stagedFocal = staged ? parseObjectPosition(staged.focalPosition) : null

  function refreshLibrary() {
    setLibraryItems(readMediaLibrary())
  }

  function clearStaged() {
    setStaged(null)
  }

  function handleSaveInlineConfig() {
    setStatusMsg(null)
    try {
      const saved = saveCloudinaryConfig({
        cloudName,
        uploadPreset,
        folder: getCloudinaryConfig().folder,
      })
      const ok = isCloudinaryConfigured(saved)
      setCloudinaryReady(ok)
      if (!ok) {
        setStatusMsg({ type: 'error', text: 'Enter both Cloud name and Unsigned upload preset.' })
        return
      }
      setSetupOpen(false)
      setStatusMsg({
        type: 'ok',
        text: staged
          ? 'Cloudinary connected! Click "Resize & Upload photo" below.'
          : 'Cloudinary connected! Choose a photo from your device.',
      })
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to save Cloudinary settings.',
      })
    }
  }

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    setStatusMsg(null)
    try {
      const buffer = await file.slice(0, 64).arrayBuffer()
      const metaCheck = validateImageUploadMeta({
        name: file.name,
        type: file.type,
        size: file.size,
        headerBytes: new Uint8Array(buffer),
        maxBytes: 10 * 1024 * 1024,
      })
      if (!metaCheck.ok) {
        setStatusMsg({ type: 'error', text: metaCheck.error })
        return
      }

      if (compact) {
        if (!isCloudinaryConfigured()) {
          setSetupOpen(true)
          setStatusMsg({
            type: 'error',
            text: 'Enter your Cloudinary Cloud name and Unsigned upload preset below first.',
          })
          return
        }
        setUploading(true)
        try {
          const optimized = await optimizeImageFileForSlot(file, {
            slot,
            fitMode: 'cover',
            focalX: 50,
            focalY: 50,
          })
          const saved = await uploadToCloudinary(optimized.file, { alreadyOptimized: true })
          onChange(saved.url)
          refreshLibrary()
          setStatusMsg({
            type: 'ok',
            text: `Resized to ${optimized.width} × ${optimized.height} px (${formatBytes(optimized.bytes)}) & uploaded with 0 transformation credits.`,
          })
        } finally {
          setUploading(false)
        }
        return
      }

      const dims = await readImageDimensionsFromFile(file)
      const previewUrl = URL.createObjectURL(file)
      const recommendedFit = suggestFitMode(slot, dims.width, dims.height)
      setStaged({
        file,
        previewUrl,
        width: dims.width,
        height: dims.height,
        fitMode: recommendedFit,
        focalPosition: position || '50% 50%',
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to read or process photo.'
      if (/preset|cloud/i.test(message)) {
        setSetupOpen(true)
      }
      setStatusMsg({ type: 'error', text: message })
    }
  }

  async function handleConfirmStagedUpload() {
    if (!staged) return
    if (!isCloudinaryConfigured()) {
      setSetupOpen(true)
      setStatusMsg({
        type: 'error',
        text: 'Enter your Cloudinary Cloud name and Unsigned upload preset below first.',
      })
      return
    }
    setStatusMsg(null)
    setUploading(true)
    try {
      const focal = parseObjectPosition(staged.focalPosition)
      const optimized = await optimizeImageFileForSlot(staged.file, {
        slot,
        fitMode: staged.fitMode,
        focalX: focal.x,
        focalY: focal.y,
      })
      const saved = await uploadToCloudinary(optimized.file, { alreadyOptimized: true })
      // Since cover/contain-blur already baked exact framing cleanly, reset CSS focal point to center.
      const nextPos = staged.fitMode === 'max-bounds' ? staged.focalPosition : '50% 50%'
      onChange(saved.url, nextPos)
      onPositionChange?.(nextPos)
      refreshLibrary()
      clearStaged()
      setStatusMsg({
        type: 'ok',
        text: `Resized (${optimized.originalWidth}×${optimized.originalHeight} → ${optimized.width}×${optimized.height} px, ${formatBytes(optimized.bytes)}) & uploaded with 0 Cloudinary transformation credits.`,
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to upload photo to Cloudinary.'
      if (/preset|cloud/i.test(message)) {
        setSetupOpen(true)
      }
      setStatusMsg({ type: 'error', text: message })
    } finally {
      setUploading(false)
    }
  }

  async function handleDownloadStagedWebp() {
    if (!staged) return
    setStatusMsg(null)
    setDownloading(true)
    try {
      const focal = parseObjectPosition(staged.focalPosition)
      const optimized = await optimizeImageFileForSlot(staged.file, {
        slot,
        fitMode: staged.fitMode,
        focalX: focal.x,
        focalY: focal.y,
      })
      const downloadUrl = URL.createObjectURL(optimized.file)
      const anchor = document.createElement('a')
      anchor.href = downloadUrl
      anchor.download = optimized.file.name
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1500)
      setStatusMsg({
        type: 'ok',
        text: `Saved ${optimized.file.name} (${optimized.width}×${optimized.height} px · ${formatBytes(optimized.bytes)}) — 0 credits used.`,
      })
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to export resized photo.',
      })
    } finally {
      setDownloading(false)
    }
  }

  function handleStagedPreviewClick(event: React.MouseEvent<HTMLDivElement>) {
    if (!staged || staged.fitMode !== 'cover') return
    const rect = event.currentTarget.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return
    const x = ((event.clientX - rect.left) / rect.width) * 100
    const y = ((event.clientY - rect.top) / rect.height) * 100
    setStaged(prev => (prev ? { ...prev, focalPosition: formatObjectPosition(x, y) } : prev))
  }

  function handlePreviewClick(event: React.MouseEvent<HTMLDivElement>) {
    if (!onPositionChange) return
    const rect = event.currentTarget.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return
    const x = ((event.clientX - rect.left) / rect.width) * 100
    const y = ((event.clientY - rect.top) / rect.height) * 100
    onPositionChange(formatObjectPosition(x, y))
  }

  return (
    <div className={`admin-field media-picker${compact ? ' is-compact' : ''}`}>
      <div className="admin-field-row">
        <label htmlFor={tab === 'url' ? inputId : undefined}>{label}</label>
        <div className="media-picker-tabs" role="tablist" aria-label="Choose image source">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'upload'}
            className={tab === 'upload' ? 'is-active' : ''}
            onClick={() => setTab('upload')}
          >
            <Upload size={12} /> Upload
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'library'}
            className={tab === 'library' ? 'is-active' : ''}
            onClick={() => {
              refreshLibrary()
              setTab('library')
            }}
          >
            <ImageIcon size={12} /> Library
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'url'}
            className={tab === 'url' ? 'is-active' : ''}
            onClick={() => setTab('url')}
          >
            <Link2 size={12} /> URL
          </button>
        </div>
      </div>

      <div className="media-spec-bar" aria-label="Photo size and quality guidelines">
        <span>
          <strong>Auto-fit:</strong> {spec.recommendedWidth} × {spec.recommendedHeight} px ({spec.aspectLabel})
        </span>
        <span aria-hidden="true">·</span>
        <span>{spec.formatsLabel}</span>
      </div>

      {tab === 'upload' && (
        <div className="media-upload-panel">
          <input
            id={fileInputId}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/avif"
            className="media-file-input"
            disabled={uploading}
            onChange={event => void handleFileChange(event)}
          />

          <label
            htmlFor={fileInputId}
            className={`media-dropzone${uploading ? ' is-busy' : ''}${!cloudinaryReady ? ' is-needs-setup' : ''}`}
          >
            {uploading ? (
              <>
                <Loader2 size={20} className="is-spinning" />
                <span>Resizing in browser &amp; uploading…</span>
              </>
            ) : (
              <>
                <Upload size={20} />
                <span><strong>{staged ? 'Choose a different photo' : 'Select photo from device'}</strong></span>
                <small>
                  Any size or quality photo is resized to crisp {spec.recommendedWidth} × {spec.recommendedHeight} px WebP in your browser · 0 Cloudinary transformation credits
                </small>
              </>
            )}
          </label>

          {staged && stagedPlan && !compact && (
            <div className="media-stage-card" aria-label="Resize and fit photo before upload">
              <div className="media-stage-head">
                <div>
                  <strong>Fit preview for {spec.label.toLowerCase()}</strong>
                  <small>
                    Original: {staged.width} × {staged.height} px ({formatBytes(staged.file.size)}) → Output: {stagedPlan.outputWidth} × {stagedPlan.outputHeight} px WebP · 0 transformation credits
                  </small>
                </div>
                <button
                  type="button"
                  className="admin-icon-btn"
                  aria-label="Discard selected photo"
                  onClick={clearStaged}
                  disabled={uploading}
                >
                  <X size={16} />
                </button>
              </div>

              <div className="media-fit-toggle" role="group" aria-label="Choose how photo fits the card">
                <button
                  type="button"
                  className={staged.fitMode === 'cover' ? 'is-active' : ''}
                  onClick={() => setStaged(prev => (prev ? { ...prev, fitMode: 'cover' } : prev))}
                >
                  <Maximize2 size={13} /> Fill card cleanly ({spec.aspectLabel})
                </button>
                <button
                  type="button"
                  className={staged.fitMode === 'contain-blur' ? 'is-active' : ''}
                  onClick={() => setStaged(prev => (prev ? { ...prev, fitMode: 'contain-blur' } : prev))}
                >
                  <Minimize2 size={13} /> Keep full photo (no crop)
                </button>
              </div>

              <div
                className={`admin-img-preview${slot === 'tour-cover' ? ' is-card-cover' : ''}${slot === 'story' ? ' is-story-cover' : ''}${staged.fitMode === 'cover' ? ' is-interactive' : ''}${staged.fitMode === 'contain-blur' ? ' is-contain-blur' : ''}`}
                style={{ aspectRatio: spec.aspectCss }}
                onClick={handleStagedPreviewClick}
                title={staged.fitMode === 'cover' ? 'Click anywhere on the photo to aim what stays centered' : undefined}
              >
                {staged.fitMode === 'contain-blur' ? (
                  <>
                    <img
                      src={staged.previewUrl}
                      alt=""
                      aria-hidden="true"
                      className="media-blur-bg"
                    />
                    <img
                      src={staged.previewUrl}
                      alt="Staged full photo preview"
                      className="media-contain-fg"
                    />
                  </>
                ) : (
                  <img
                    src={staged.previewUrl}
                    alt="Staged cover preview"
                    style={{ objectPosition: staged.focalPosition }}
                  />
                )}

                {slot === 'tour-cover' && (
                  <>
                    <div className="media-cover-scrim" aria-hidden="true" />
                    {coverOverlayLabel && (
                      <span className="media-cover-location-preview">
                        <MapPin size={12} /> {coverOverlayLabel}
                      </span>
                    )}
                  </>
                )}

                {staged.fitMode === 'cover' && stagedFocal && (
                  <span
                    className="media-focal-marker"
                    style={{ left: `${stagedFocal.x}%`, top: `${stagedFocal.y}%` }}
                    aria-hidden="true"
                  />
                )}

                <span className="media-preview-badge">
                  Ready: {stagedPlan.outputWidth} × {stagedPlan.outputHeight} px · {staged.fitMode === 'cover' ? '4:3 fit' : 'Full photo'}
                </span>
              </div>

              {staged.fitMode === 'cover' && (
                <div className="media-framing-bar">
                  <span className="media-framing-label">
                    <Crosshair size={13} /> Crop aim ({staged.focalPosition}) — click preview or pick:
                  </span>
                  <div className="media-framing-presets" role="group" aria-label="Crop aim presets">
                    {COVER_FRAMING_PRESETS.map(preset => (
                      <button
                        key={preset.value}
                        type="button"
                        className={staged.focalPosition.trim() === preset.value ? 'is-active' : ''}
                        onClick={() =>
                          setStaged(prev => (prev ? { ...prev, focalPosition: preset.value } : prev))
                        }
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="media-stage-actions">
                <button
                  type="button"
                  className="button button-green"
                  disabled={uploading || downloading}
                  onClick={() => void handleConfirmStagedUpload()}
                >
                  {uploading ? (
                    <><Loader2 size={14} className="is-spinning" /> Optimizing &amp; uploading…</>
                  ) : (
                    <><Upload size={14} /> {cloudinaryReady ? 'Resize & Upload photo' : 'Connect Cloudinary to upload'}</>
                  )}
                </button>
                <button
                  type="button"
                  className="admin-btn-quiet"
                  disabled={uploading || downloading}
                  onClick={() => void handleDownloadStagedWebp()}
                >
                  <Download size={14} /> {downloading ? 'Preparing…' : 'Save resized WebP'}
                </button>
                <button
                  type="button"
                  className="admin-link-btn"
                  disabled={uploading}
                  onClick={clearStaged}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {cloudinaryReady && !setupOpen && (
            <div className="media-conn-strip">
              <span>
                Cloudinary: <strong>{cloudName}</strong> · Preset: <strong>{uploadPreset}</strong>
              </span>
              <button
                type="button"
                className="admin-link-btn"
                onClick={() => setSetupOpen(true)}
              >
                Edit name / preset
              </button>
            </div>
          )}

          {(!cloudinaryReady || setupOpen) && (
            <div className="media-inline-setup">
              <div className="media-inline-setup-head">
                <strong>{cloudinaryReady ? 'Edit Cloudinary settings' : 'Connect Cloudinary (optional direct upload)'}</strong>
                {cloudinaryReady && (
                  <button type="button" className="admin-link-btn" onClick={() => setSetupOpen(false)}>
                    Hide
                  </button>
                )}
              </div>
              <div className="admin-form-grid-2">
                <input
                  type="text"
                  placeholder="Cloud name (from Cloudinary Dashboard)"
                  aria-label="Cloudinary cloud name"
                  value={cloudName}
                  onChange={event => setCloudName(event.target.value)}
                />
                <input
                  type="text"
                  placeholder="Unsigned upload preset name"
                  aria-label="Cloudinary unsigned upload preset"
                  value={uploadPreset}
                  onChange={event => setUploadPreset(event.target.value)}
                />
              </div>
              <div className="media-inline-setup-actions">
                <button
                  type="button"
                  className="admin-btn-quiet"
                  onClick={handleSaveInlineConfig}
                >
                  <Cloud size={13} /> {cloudinaryReady ? 'Save settings' : 'Save & unlock upload'}
                </button>
                <small>Create an Unsigned preset in Cloudinary → Settings → Upload (leave transformations off to use 0 transformation credits).</small>
              </div>
            </div>
          )}

          {statusMsg && (
            <p className={statusMsg.type === 'ok' ? 'media-status-ok' : 'admin-error-inline'} role="status">
              {statusMsg.text}
            </p>
          )}
        </div>
      )}

      {tab === 'url' && (
        <div className="admin-url-row">
          <Link2 size={15} aria-hidden="true" />
          <input
            id={inputId}
            type="text"
            value={value}
            placeholder="https://... or /images/hero-ella.jpg"
            onChange={event => onChange(event.target.value)}
          />
        </div>
      )}

      {tab === 'library' && (
        <div className="media-library-panel">
          {libraryItems.length > 0 && (
            <div className="media-library-group">
              <div className="media-library-heading">Uploaded photos ({libraryItems.length})</div>
              <div className="admin-gallery-grid" role="group" aria-label="Uploaded photos">
                {libraryItems.map(item => {
                  const selected = value.trim() === item.url
                  return (
                    <div key={item.id} className={`admin-gallery-choice media-lib-card${selected ? ' is-selected' : ''}`}>
                      <button
                        type="button"
                        className="media-lib-select"
                        onClick={() => onChange(item.url)}
                      >
                        <img src={item.url} alt={item.label} referrerPolicy="no-referrer" />
                        <span>{item.label}</span>
                        {selected && <i aria-hidden="true"><Check size={13} /></i>}
                      </button>
                      <button
                        type="button"
                        className="media-lib-remove"
                        aria-label={`Remove ${item.label} from list`}
                        onClick={() => setLibraryItems(removeFromMediaLibrary(item.id))}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          <div className="media-library-group">
            <div className="media-library-heading">Built-in Sri Lanka photos</div>
            <div className="admin-gallery-grid" role="group" aria-label="Curated Sri Lanka images">
              {CURATED_IMAGES.map(item => {
                const selected = value.trim() === item.url
                return (
                  <button
                    key={item.url}
                    type="button"
                    className={`admin-gallery-choice${selected ? ' is-selected' : ''}`}
                    onClick={() => onChange(item.url, item.position)}
                  >
                    <img src={item.url} alt={item.label} referrerPolicy="no-referrer" />
                    <span>{item.label}</span>
                    {selected && <i aria-hidden="true"><Check size={13} /></i>}
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      )}

      {value && valid && !compact && !staged && (
        <div className="media-preview-stack">
          <div
            className={`admin-img-preview${slot === 'tour-cover' ? ' is-card-cover' : ''}${slot === 'story' ? ' is-story-cover' : ''}${onPositionChange ? ' is-interactive' : ''}`}
            style={{ aspectRatio: spec.aspectCss }}
            onClick={handlePreviewClick}
            title={onPositionChange ? 'Click anywhere on the photo to set its focal point' : undefined}
          >
            {!previewLoadError ? (
              <img
                src={value}
                alt="Cover preview"
                referrerPolicy="no-referrer"
                style={{ objectPosition: position }}
                onLoad={event => {
                  const { naturalWidth, naturalHeight } = event.currentTarget
                  setPreviewFeedback(evaluateImageDimensions(slot, naturalWidth, naturalHeight))
                  setPreviewLoadError(false)
                }}
                onError={() => {
                  setPreviewFeedback(null)
                  setPreviewLoadError(true)
                }}
              />
            ) : (
              <div className="media-preview-fallback">
                <ImageIcon size={24} />
                <span>Could not load image preview — check the photo URL</span>
              </div>
            )}

            {slot === 'tour-cover' && !previewLoadError && (
              <>
                <div className="media-cover-scrim" aria-hidden="true" />
                {coverOverlayLabel && (
                  <span className="media-cover-location-preview">
                    <MapPin size={12} /> {coverOverlayLabel}
                  </span>
                )}
              </>
            )}

            {onPositionChange && !previewLoadError && (
              <span
                className="media-focal-marker"
                style={{ left: `${parsedPos.x}%`, top: `${parsedPos.y}%` }}
                aria-hidden="true"
              />
            )}

            <span className={`media-preview-badge${isCloudinaryUrl ? ' is-cloudinary' : ''}`}>
              {isCloudinaryUrl ? (
                <><Cloud size={12} /> Cloudinary</>
              ) : (
                <><ImageIcon size={12} /> {value.startsWith('/') ? 'Built-in' : 'External URL'}</>
              )}
              {previewFeedback && (
                <span className="media-preview-dims"> · {previewFeedback.dimensionsText}</span>
              )}
            </span>
          </div>

          {previewFeedback && (
            <p className={`media-quality-note ${previewFeedback.status === 'warn' ? 'is-warn' : 'is-ok'}`}>
              {previewFeedback.status === 'warn' ? <AlertTriangle size={14} /> : <CheckCircle2 size={14} />}
              <span>{previewFeedback.message}</span>
            </p>
          )}

          {onPositionChange && (
            <div className="media-framing-bar">
              <span className="media-framing-label">
                <Crosshair size={13} /> Cover framing ({position}) — click photo or choose:
              </span>
              <div className="media-framing-presets" role="group" aria-label="Quick cover framing presets">
                {COVER_FRAMING_PRESETS.map(preset => (
                  <button
                    key={preset.value}
                    type="button"
                    className={position.trim() === preset.value ? 'is-active' : ''}
                    onClick={() => onPositionChange(preset.value)}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {value && !valid && (
        <p className="admin-error-inline">
          Select a photo to resize and upload, or enter a valid HTTPS image URL.
        </p>
      )}
    </div>
  )
}

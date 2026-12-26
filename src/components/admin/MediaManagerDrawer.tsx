import { useRef, useState } from 'react'
import {
  Check,
  Cloud,
  Copy,
  Loader2,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import {
  clearCloudinaryConfig,
  formatBytes,
  getCloudinaryConfig,
  getEnvCloudinaryConfig,
  isCloudinaryConfigured,
  readMediaLibrary,
  removeFromMediaLibrary,
  saveCloudinaryConfig,
  uploadToCloudinary,
} from '../../lib/mediaService'
import type { MediaItem } from '../../lib/mediaService'

interface Props {
  onClose: () => void
  onNotify: (type: 'ok' | 'error', text: string) => void
}

export function MediaManagerDrawer({ onClose, onNotify }: Props) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const envCfg = getEnvCloudinaryConfig()
  const [cloudName, setCloudName] = useState(() => getCloudinaryConfig().cloudName)
  const [uploadPreset, setUploadPreset] = useState(() => getCloudinaryConfig().uploadPreset)
  const [folder, setFolder] = useState(() => getCloudinaryConfig().folder)
  const [configured, setConfigured] = useState(() => isCloudinaryConfigured())
  const [items, setItems] = useState<MediaItem[]>(() => readMediaLibrary())
  const [uploading, setUploading] = useState(false)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [configError, setConfigError] = useState<string | null>(null)

  function refresh() {
    setItems(readMediaLibrary())
  }

  function handleSaveConfig(event: React.FormEvent) {
    event.preventDefault()
    setConfigError(null)
    try {
      const saved = saveCloudinaryConfig({ cloudName, uploadPreset, folder })
      const ok = isCloudinaryConfigured(saved)
      setConfigured(ok)
      onNotify('ok', ok ? 'Cloudinary connected. Ready to upload photos from your device.' : 'Cloudinary settings cleared.')
    } catch (err) {
      setConfigError(err instanceof Error ? err.message : 'Unable to save Cloudinary settings.')
    }
  }

  function handleResetConfig() {
    clearCloudinaryConfig()
    setCloudName(envCfg.cloudName)
    setUploadPreset(envCfg.uploadPreset)
    setFolder(envCfg.folder)
    setConfigured(isCloudinaryConfigured(envCfg))
    onNotify('ok', 'Reset Cloudinary settings to environment defaults.')
  }

  async function handleFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return
    setUploading(true)
    let uploadedCount = 0
    let lastError = ''
    try {
      for (const file of Array.from(fileList)) {
        try {
          await uploadToCloudinary(file)
          uploadedCount++
        } catch (err) {
          lastError = err instanceof Error ? err.message : 'Upload failed.'
        }
      }
      refresh()
      if (uploadedCount > 0) {
        onNotify(
          'ok',
          `Uploaded ${uploadedCount} ${uploadedCount === 1 ? 'photo' : 'photos'} to Cloudinary.`
        )
      }
      if (lastError) {
        onNotify('error', lastError)
      }
    } finally {
      setUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  async function handleCopy(item: MediaItem) {
    try {
      await navigator.clipboard.writeText(item.url)
      setCopiedId(item.id)
      window.setTimeout(() => setCopiedId(null), 1800)
    } catch {
      onNotify('error', 'Unable to copy automatically in this browser.')
    }
  }

  return (
    <div
      className="studio-drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Cloudinary Media Library"
      onClick={event => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="studio-drawer">
        <header className="studio-drawer-head">
          <div>
            <span className="eyebrow">Zenvora media</span>
            <h2>Cloudinary Media</h2>
          </div>
          <button type="button" className="admin-icon-btn" aria-label="Close media drawer" onClick={onClose}>
            <X size={20} />
          </button>
        </header>

        <div className="studio-drawer-body media-drawer-body">
          <section className="media-card">
            <div className="media-card-head">
              <div>
                <h3><Cloud size={17} /> Cloudinary connection</h3>
                <p>Enter your Cloud name and an unsigned upload preset (no API secret needed).</p>
              </div>
              <span className={`media-conn-badge${configured ? ' is-ok' : ''}`}>
                {configured ? 'Connected' : 'Not set'}
              </span>
            </div>

            <form className="media-config-form" onSubmit={handleSaveConfig}>
              {configError && <p className="admin-error-inline" role="alert">{configError}</p>}
              <div className="admin-form-grid-3">
                <div className="admin-field">
                  <label htmlFor="cld-cloud-name">Cloud name</label>
                  <input
                    id="cld-cloud-name"
                    type="text"
                    placeholder="e.g. dxyz123ab"
                    value={cloudName}
                    onChange={event => setCloudName(event.target.value)}
                  />
                </div>
                <div className="admin-field">
                  <label htmlFor="cld-preset">Unsigned upload preset</label>
                  <input
                    id="cld-preset"
                    type="text"
                    placeholder="e.g. zenvora_unsigned"
                    value={uploadPreset}
                    onChange={event => setUploadPreset(event.target.value)}
                  />
                </div>
                <div className="admin-field">
                  <label htmlFor="cld-folder">Folder (optional)</label>
                  <input
                    id="cld-folder"
                    type="text"
                    placeholder="zenvora"
                    value={folder}
                    onChange={event => setFolder(event.target.value)}
                  />
                </div>
              </div>
              <div className="media-config-actions">
                <button type="submit" className="button button-green">
                  Save Cloudinary settings
                </button>
                {(cloudName !== envCfg.cloudName || uploadPreset !== envCfg.uploadPreset) && (
                  <button type="button" className="admin-btn-quiet" onClick={handleResetConfig}>
                    Reset
                  </button>
                )}
              </div>
            </form>
          </section>

          <section className="media-card">
            <div className="media-card-head">
              <div>
                <h3><Upload size={17} /> Upload from device</h3>
                <p>Select one or more photos from your phone or computer to upload straight to Cloudinary.</p>
              </div>
            </div>

            {!configured ? (
              <div className="media-inline-notice">
                <p>Save your Cloud name and unsigned upload preset above to start uploading photos from your device.</p>
              </div>
            ) : (
              <>
                <input
                  id="media-drawer-file-input"
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp,image/avif"
                  className="media-file-input"
                  disabled={uploading}
                  onChange={event => void handleFiles(event.target.files)}
                />
                <label
                  htmlFor="media-drawer-file-input"
                  className={`media-dropzone${uploading ? ' is-busy' : ''}`}
                >
                  {uploading ? (
                    <>
                      <Loader2 size={22} className="is-spinning" />
                      <span>Uploading to Cloudinary…</span>
                    </>
                  ) : (
                    <>
                      <Upload size={22} />
                      <span><strong>Select photos from device</strong></span>
                      <small>Opens your phone gallery or computer files · resized to crisp WebP in browser (0 transformation credits)</small>
                    </>
                  )}
                </label>
              </>
            )}
          </section>

          <section className="media-card">
            <div className="media-card-head">
              <h3>Uploaded library ({items.length})</h3>
            </div>

            {items.length === 0 ? (
              <div className="admin-empty">
                No Cloudinary photos uploaded yet. Choose photos from your device above or inside any hero, tour, or story editor.
              </div>
            ) : (
              <div className="media-drawer-grid">
                {items.map(item => (
                  <article key={item.id} className="media-drawer-tile">
                    <div className="media-drawer-thumb">
                      <img src={item.url} alt={item.label} referrerPolicy="no-referrer" />
                      <span className="media-source-tag is-cloudinary">Cloudinary</span>
                    </div>
                    <div className="media-drawer-meta">
                      <strong title={item.label}>{item.label}</strong>
                      <small>{item.bytes ? formatBytes(item.bytes) : 'Cloudinary CDN'}</small>
                    </div>
                    <div className="media-drawer-actions">
                      <button
                        type="button"
                        className="admin-btn-quiet"
                        onClick={() => void handleCopy(item)}
                      >
                        {copiedId === item.id ? <><Check size={13} /> Copied</> : <><Copy size={13} /> Copy URL</>}
                      </button>
                      <button
                        type="button"
                        className="admin-icon-btn admin-icon-danger"
                        aria-label={`Remove ${item.label} from list`}
                        onClick={() => {
                          setItems(removeFromMediaLibrary(item.id))
                          onNotify('ok', 'Removed from quick-pick list (still hosted in Cloudinary).')
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}

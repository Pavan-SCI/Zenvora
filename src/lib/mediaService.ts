import { optimizeImageFileForSlot } from './clientImageOptimizer'
import type { ImageFitMode } from './clientImageOptimizer'
import type { ImageSlotKind } from './imageGuidance'
import { ALLOWED_CLOUDINARY_FORMATS, validateImageUploadMeta } from './imageValidation'
import { isValidImageSrc } from './validation'

export interface MediaItem {
  id: string
  url: string
  label: string
  createdAt: number
  bytes?: number
  width?: number
  height?: number
  publicId?: string
}

export interface CloudinaryConfig {
  cloudName: string
  uploadPreset: string
  folder: string
}

const CLOUDINARY_CONFIG_KEY = 'zenvora.cloudinary.config.v1'
const MEDIA_LIBRARY_KEY = 'zenvora.media.library.v1'
const STORY_IMAGE_CACHE_KEY = 'zenvora.story.media.v1'
export const CLOUDINARY_UPDATED_EVENT = 'zenvora:cloudinary-updated'

const MAX_CLOUDINARY_BYTES = 10 * 1024 * 1024 // 10 MB
const MAX_LIBRARY_ITEMS = 120

function safeParseJson<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export function getEnvCloudinaryConfig(): CloudinaryConfig {
  const cloudName = String(import.meta.env.VITE_CLOUDINARY_CLOUD_NAME ?? '').trim()
  const uploadPreset = String(import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET ?? '').trim()
  const folder = String(import.meta.env.VITE_CLOUDINARY_FOLDER ?? 'zenvora').trim() || 'zenvora'
  return { cloudName, uploadPreset, folder }
}

export function getCloudinaryConfig(): CloudinaryConfig {
  const envCfg = getEnvCloudinaryConfig()
  if (typeof window === 'undefined') return envCfg
  const stored = safeParseJson<Partial<CloudinaryConfig>>(
    window.localStorage.getItem(CLOUDINARY_CONFIG_KEY),
    {}
  )
  return {
    cloudName: (stored.cloudName ?? envCfg.cloudName).trim(),
    uploadPreset: (stored.uploadPreset ?? envCfg.uploadPreset).trim(),
    folder: (stored.folder ?? envCfg.folder).trim() || 'zenvora',
  }
}

export function isCloudinaryConfigured(config?: CloudinaryConfig): boolean {
  const cfg = config ?? getCloudinaryConfig()
  return Boolean(
    cfg.cloudName &&
    cfg.uploadPreset &&
    /^[a-zA-Z0-9_-]{2,80}$/.test(cfg.cloudName) &&
    /^[a-zA-Z0-9_.\-]{1,100}$/.test(cfg.uploadPreset)
  )
}

export function saveCloudinaryConfig(config: CloudinaryConfig): CloudinaryConfig {
  const clean: CloudinaryConfig = {
    cloudName: config.cloudName.trim(),
    uploadPreset: config.uploadPreset.trim(),
    folder: config.folder.trim().replace(/^\/+|\/+$/g, '') || 'zenvora',
  }
  if (clean.cloudName && !/^[a-zA-Z0-9_-]{2,80}$/.test(clean.cloudName)) {
    throw new Error('Cloud name can only contain letters, numbers, hyphens, and underscores.')
  }
  if (clean.uploadPreset && !/^[a-zA-Z0-9_.\-]{1,100}$/.test(clean.uploadPreset)) {
    throw new Error('Upload preset contains invalid characters.')
  }
  if (clean.folder && !/^[a-zA-Z0-9/_-]{1,80}$/.test(clean.folder)) {
    throw new Error('Folder name can only contain letters, numbers, slashes, hyphens, and underscores.')
  }
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(CLOUDINARY_CONFIG_KEY, JSON.stringify(clean))
    window.dispatchEvent(new Event(CLOUDINARY_UPDATED_EVENT))
  }
  return clean
}

export function clearCloudinaryConfig(): void {
  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(CLOUDINARY_CONFIG_KEY)
    window.dispatchEvent(new Event(CLOUDINARY_UPDATED_EVENT))
  }
}

export function readMediaLibrary(): MediaItem[] {
  if (typeof window === 'undefined') return []
  const items = safeParseJson<Array<Partial<MediaItem>>>(
    window.localStorage.getItem(MEDIA_LIBRARY_KEY),
    []
  )
  if (!Array.isArray(items)) return []
  return items
    .filter(
      (item): item is MediaItem =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.url === 'string' &&
        item.url.startsWith('https://')
    )
    .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))
}

function writeMediaLibrary(items: MediaItem[]): void {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(MEDIA_LIBRARY_KEY, JSON.stringify(items.slice(0, MAX_LIBRARY_ITEMS)))
}

export function addToMediaLibrary(item: Omit<MediaItem, 'id' | 'createdAt'>): MediaItem {
  const existing = readMediaLibrary()
  const duplicate = existing.find(entry => entry.url === item.url)
  if (duplicate) return duplicate

  const created: MediaItem = {
    ...item,
    id: `media-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: Date.now(),
  }
  writeMediaLibrary([created, ...existing])
  return created
}

export function removeFromMediaLibrary(id: string): MediaItem[] {
  const next = readMediaLibrary().filter(item => item.id !== id)
  writeMediaLibrary(next)
  return next
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function readLocalStoryImage(): { url: string; alt?: string } | null {
  if (typeof window === 'undefined') return null
  const parsed = safeParseJson<{ url?: string; alt?: string } | null>(
    window.localStorage.getItem(STORY_IMAGE_CACHE_KEY),
    null
  )
  return parsed?.url && isValidImageSrc(parsed.url)
    ? { url: parsed.url.trim(), alt: parsed.alt }
    : null
}

export function saveLocalStoryImage(url: string, alt?: string): void {
  if (typeof window === 'undefined' || !isValidImageSrc(url)) return
  try {
    window.localStorage.setItem(STORY_IMAGE_CACHE_KEY, JSON.stringify({ url: url.trim(), alt }))
  } catch {
    // Ignore storage errors for optional cache.
  }
}

export function optimizeCloudinaryUrl(url: string, width = 1920): string {
  const trimmed = url.trim()
  if (!trimmed.startsWith('https://res.cloudinary.com/')) return trimmed
  if (trimmed.includes('/image/upload/f_auto')) return trimmed
  const safeWidth = Math.max(200, Math.min(2400, Math.round(width)))
  return trimmed.replace(
    '/image/upload/',
    `/image/upload/f_auto,q_auto:good,c_limit,w_${safeWidth}/`
  )
}

async function validateImageFile(file: File): Promise<void> {
  const buffer = await file.slice(0, 64).arrayBuffer()
  const headerBytes = new Uint8Array(buffer)
  const result = validateImageUploadMeta({
    name: file.name,
    type: file.type,
    size: file.size,
    headerBytes,
    maxBytes: MAX_CLOUDINARY_BYTES,
  })
  if (!result.ok) {
    throw new Error(result.error)
  }
}

function stripFileExtension(filename: string): string {
  return filename.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 60) || 'Uploaded photo'
}

export interface UploadToCloudinaryOptions {
  slot?: ImageSlotKind
  fitMode?: ImageFitMode
  focalX?: number
  focalY?: number
  alreadyOptimized?: boolean
}

export async function uploadToCloudinary(
  file: File,
  options: UploadToCloudinaryOptions = {}
): Promise<MediaItem> {
  await validateImageFile(file)
  const config = getCloudinaryConfig()
  if (!isCloudinaryConfigured(config)) {
    throw new Error('Cloudinary is not set up yet. Open Media settings to add your Cloud name and unsigned upload preset.')
  }

  let uploadFile = file
  if (!options.alreadyOptimized && typeof document !== 'undefined') {
    try {
      const optimized = await optimizeImageFileForSlot(file, {
        slot: options.slot ?? 'tour-cover',
        fitMode: options.fitMode ?? 'max-bounds',
        focalX: options.focalX ?? 50,
        focalY: options.focalY ?? 50,
      })
      uploadFile = optimized.file
    } catch {
      // Safe fallback to original validated file if browser canvas encoding is unavailable
      uploadFile = file
    }
  }

  const formData = new FormData()
  formData.append('file', uploadFile)
  formData.append('upload_preset', config.uploadPreset)
  if (config.folder) {
    formData.append('folder', config.folder)
  }

  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName)}/image/upload`
  const response = await fetch(endpoint, {
    method: 'POST',
    body: formData,
  })

  let data: Record<string, unknown> = {}
  try {
    data = (await response.json()) as Record<string, unknown>
  } catch {
    throw new Error('Cloudinary returned an unexpected response.')
  }

  if (!response.ok) {
    const errObj = data.error as { message?: string } | undefined
    throw new Error(errObj?.message || `Cloudinary upload failed (HTTP ${response.status}).`)
  }

  if (typeof data.resource_type === 'string' && data.resource_type.toLowerCase() !== 'image') {
    throw new Error('Only image uploads are permitted.')
  }

  if (typeof data.format === 'string' && !ALLOWED_CLOUDINARY_FORMATS.has(data.format.toLowerCase())) {
    throw new Error('Unsupported or unsafe image format returned by Cloudinary.')
  }

  const secureUrl = String(data.secure_url ?? '')
  if (!secureUrl.startsWith('https://res.cloudinary.com/')) {
    throw new Error('Unexpected image URL returned from Cloudinary.')
  }

  // Return direct secureUrl without injecting /f_auto,q_auto/ transformations so 0 transformation credits are used.
  return addToMediaLibrary({
    url: secureUrl,
    label: stripFileExtension(file.name),
    bytes: typeof data.bytes === 'number' ? data.bytes : uploadFile.size,
    width: typeof data.width === 'number' ? data.width : undefined,
    height: typeof data.height === 'number' ? data.height : undefined,
    publicId: typeof data.public_id === 'string' ? data.public_id : undefined,
  })
}

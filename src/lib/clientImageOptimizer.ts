import { IMAGE_SLOT_SPECS } from './imageGuidance'
import type { ImageSlotKind } from './imageGuidance'

export type ImageFitMode = 'cover' | 'contain-blur' | 'max-bounds'

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface ClientResizePlan {
  fitMode: ImageFitMode
  outputWidth: number
  outputHeight: number
  srcRect: Rect
  destRect: Rect
  upscaled: boolean
}

export interface OptimizedImageResult {
  file: File
  originalWidth: number
  originalHeight: number
  originalBytes: number
  width: number
  height: number
  bytes: number
  fitMode: ImageFitMode
  format: 'webp' | 'jpeg'
}

const DEFAULT_WEBP_QUALITY = 0.88
const DEFAULT_JPEG_QUALITY = 0.88

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 50
  return Math.max(0, Math.min(100, value))
}

/**
 * Computes the exact source crop rectangle inside an image of (srcW, srcH)
 * to match targetAspect around the focal point (focalX%, focalY%).
 */
export function computeCoverCropRect(
  srcW: number,
  srcH: number,
  targetAspect: number,
  focalX = 50,
  focalY = 50
): Rect {
  const safeW = Math.max(1, srcW)
  const safeH = Math.max(1, srcH)
  const safeAspect = Math.max(0.1, targetAspect)
  const srcAspect = safeW / safeH

  let cropW = safeW
  let cropH = safeH

  if (srcAspect > safeAspect) {
    // Source is wider than target frame -> trim left/right around focalX
    cropW = Math.max(1, Math.round(safeH * safeAspect))
    cropH = safeH
  } else if (srcAspect < safeAspect) {
    // Source is taller than target frame -> trim top/bottom around focalY
    cropW = safeW
    cropH = Math.max(1, Math.round(safeW / safeAspect))
  }

  const maxOffsetX = Math.max(0, safeW - cropW)
  const maxOffsetY = Math.max(0, safeH - cropH)

  const fx = clampPercent(focalX) / 100
  const fy = clampPercent(focalY) / 100

  const desiredX = fx * safeW - cropW / 2
  const desiredY = fy * safeH - cropH / 2

  const x = Math.max(0, Math.min(maxOffsetX, Math.round(desiredX)))
  const y = Math.max(0, Math.min(maxOffsetY, Math.round(desiredY)))

  return {
    x,
    y,
    width: Math.min(safeW - x, cropW),
    height: Math.min(safeH - y, cropH),
  }
}

/**
 * Computes centered contain placement inside a target (targetW, targetH) frame
 * so 100% of the subject stays visible without distortion.
 */
export function computeContainRect(
  srcW: number,
  srcH: number,
  targetW: number,
  targetH: number,
  paddingRatio = 0.04
): Rect {
  const safeW = Math.max(1, srcW)
  const safeH = Math.max(1, srcH)
  const safeTargetW = Math.max(1, targetW)
  const safeTargetH = Math.max(1, targetH)
  const safePad = Math.max(0, Math.min(0.2, paddingRatio))

  const innerW = safeTargetW * (1 - safePad * 2)
  const innerH = safeTargetH * (1 - safePad * 2)
  const scale = Math.min(innerW / safeW, innerH / safeH)

  const drawW = Math.max(1, Math.round(safeW * scale))
  const drawH = Math.max(1, Math.round(safeH * scale))
  const x = Math.round((safeTargetW - drawW) / 2)
  const y = Math.round((safeTargetH - drawH) / 2)

  return { x, y, width: drawW, height: drawH }
}

/**
 * Picks the cleanest default fit mode for a photo in the target slot.
 * Always keeps full-bleed 'cover' for natural card proportions, and stays
 * predictable for every slot.
 */
export function suggestFitMode(
  slot: ImageSlotKind,
  srcWidth: number,
  srcHeight: number
): ImageFitMode {
  if (srcWidth <= 0 || srcHeight <= 0) return 'cover'
  const spec = IMAGE_SLOT_SPECS[slot]
  const srcRatio = srcWidth / srcHeight
  const targetRatio = spec.recommendedWidth / spec.recommendedHeight
  const mismatch = Math.max(srcRatio / targetRatio, targetRatio / srcRatio)
  // Extreme vertical or panoramic screenshots (> 1.85x mismatch) benefit from full-photo mode,
  // while standard photos crop cleanly edge-to-edge like the Kandy cover card.
  return mismatch > 1.85 ? 'contain-blur' : 'cover'
}

/**
 * Calculates exact client-side canvas resize & crop dimensions for any uploaded image.
 * Avoids unnecessary bloating on smaller images while shrinking large DSLR/phone photos cleanly.
 */
export function computeClientResizePlan(input: {
  srcWidth: number
  srcHeight: number
  slot: ImageSlotKind
  fitMode?: ImageFitMode
  focalX?: number
  focalY?: number
}): ClientResizePlan {
  const spec = IMAGE_SLOT_SPECS[input.slot]
  const safeSrcW = Math.max(1, Math.round(input.srcWidth))
  const safeSrcH = Math.max(1, Math.round(input.srcHeight))
  const fitMode = input.fitMode ?? 'cover'
  const targetW = spec.recommendedWidth
  const targetH = spec.recommendedHeight
  const targetAspect = targetW / targetH

  if (fitMode === 'max-bounds') {
    const scale = Math.min(1, targetW / safeSrcW, targetH / safeSrcH)
    const outW = Math.max(1, Math.round(safeSrcW * scale))
    const outH = Math.max(1, Math.round(safeSrcH * scale))
    return {
      fitMode,
      outputWidth: outW,
      outputHeight: outH,
      srcRect: { x: 0, y: 0, width: safeSrcW, height: safeSrcH },
      destRect: { x: 0, y: 0, width: outW, height: outH },
      upscaled: false,
    }
  }

  if (fitMode === 'contain-blur') {
    // Output at least 1200px wide (up to targetW) for clean blur canvas + sharp foreground
    const scaleUpCap = Math.max(targetW * 0.75, Math.min(targetW, safeSrcW))
    const outW = Math.round(scaleUpCap)
    const outH = Math.round(outW / targetAspect)
    return {
      fitMode,
      outputWidth: outW,
      outputHeight: outH,
      srcRect: { x: 0, y: 0, width: safeSrcW, height: safeSrcH },
      destRect: computeContainRect(safeSrcW, safeSrcH, outW, outH, 0.045),
      upscaled: outW > safeSrcW && outH > safeSrcH,
    }
  }

  // 'cover': exact slot aspect ratio crop around focal point.
  const srcRect = computeCoverCropRect(
    safeSrcW,
    safeSrcH,
    targetAspect,
    input.focalX ?? 50,
    input.focalY ?? 50
  )

  // Shrink oversized crops cleanly to targetW x targetH; avoid inflating tiny originals > 1.35x.
  let outW: number
  let outH: number
  let upscaled = false

  if (srcRect.width >= targetW) {
    outW = targetW
    outH = targetH
  } else if (srcRect.width >= spec.minWidth * 0.75) {
    // Already crisp enough (e.g. >= 900px wide for a 390px card); keep exact 4:3 pixels without blur.
    outW = srcRect.width
    outH = Math.max(1, Math.round(outW / targetAspect))
  } else {
    // Gently upscale low-res small images (max 1.5x, capped at minWidth) so small cards look tidy.
    const boostedW = Math.min(spec.minWidth, Math.round(srcRect.width * 1.5))
    outW = Math.max(srcRect.width, boostedW)
    outH = Math.max(1, Math.round(outW / targetAspect))
    upscaled = outW > srcRect.width
  }

  return {
    fitMode: 'cover',
    outputWidth: outW,
    outputHeight: outH,
    srcRect,
    destRect: { x: 0, y: 0, width: outW, height: outH },
    upscaled,
  }
}

function replaceFileExtension(filename: string, ext: 'webp' | 'jpg'): string {
  const base = filename.replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'zenvora-photo'
  return `${base.slice(0, 64)}.${ext}`
}

function loadImageElement(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Could not decode selected photo.'))
    img.src = url
  })
}

export async function readImageDimensionsFromFile(file: File): Promise<{
  width: number
  height: number
}> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file)
      const dims = { width: bitmap.width, height: bitmap.height }
      bitmap.close()
      return dims
    } catch {
      // Fallback to HTMLImageElement below
    }
  }
  const objectUrl = URL.createObjectURL(file)
  try {
    const img = await loadImageElement(objectUrl)
    return {
      width: img.naturalWidth,
      height: img.naturalHeight,
    }
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

function drawSteppedRegion(
  source: CanvasImageSource,
  srcRect: Rect,
  destCanvas: HTMLCanvasElement,
  destRect: Rect
): void {
  const ctx = destCanvas.getContext('2d')
  if (!ctx) throw new Error('Browser canvas unavailable.')
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'

  // Multi-step halving avoids aliasing/jaggies when shrinking large 4K+ camera photos.
  let curSource: CanvasImageSource = source
  let curX = srcRect.x
  let curY = srcRect.y
  let curW = srcRect.width
  let curH = srcRect.height

  const tempCanvases: HTMLCanvasElement[] = []

  while (curW * 0.5 > destRect.width && curH * 0.5 > destRect.height) {
    const nextW = Math.max(destRect.width, Math.round(curW * 0.5))
    const nextH = Math.max(destRect.height, Math.round(curH * 0.5))
    const stepCanvas = document.createElement('canvas')
    stepCanvas.width = nextW
    stepCanvas.height = nextH
    const stepCtx = stepCanvas.getContext('2d')
    if (!stepCtx) break
    stepCtx.imageSmoothingEnabled = true
    stepCtx.imageSmoothingQuality = 'high'
    stepCtx.drawImage(curSource, curX, curY, curW, curH, 0, 0, nextW, nextH)
    tempCanvases.push(stepCanvas)
    curSource = stepCanvas
    curX = 0
    curY = 0
    curW = nextW
    curH = nextH
  }

  ctx.drawImage(
    curSource,
    curX,
    curY,
    curW,
    curH,
    destRect.x,
    destRect.y,
    destRect.width,
    destRect.height
  )

  for (const c of tempCanvases) {
    c.width = 0
    c.height = 0
  }
}

function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string, quality: number): Promise<Blob | null> {
  return new Promise(resolve => {
    canvas.toBlob(blob => resolve(blob), mimeType, quality)
  })
}

/**
 * Resizes, crops/frames, and compresses an image file 100% locally in the browser
 * so zero Cloudinary transformation credits are needed and uploads stay fast & crisp.
 */
export async function optimizeImageFileForSlot(
  file: File,
  options: {
    slot: ImageSlotKind
    fitMode?: ImageFitMode
    focalX?: number
    focalY?: number
    quality?: number
  }
): Promise<OptimizedImageResult> {
  const objectUrl = URL.createObjectURL(file)
  let bitmap: ImageBitmap | null = null
  let source: CanvasImageSource
  let srcWidth = 0
  let srcHeight = 0

  try {
    if (typeof createImageBitmap === 'function') {
      try {
        bitmap = await createImageBitmap(file)
        source = bitmap
        srcWidth = bitmap.width
        srcHeight = bitmap.height
      } catch {
        const img = await loadImageElement(objectUrl)
        source = img
        srcWidth = img.naturalWidth
        srcHeight = img.naturalHeight
      }
    } else {
      const img = await loadImageElement(objectUrl)
      source = img
      srcWidth = img.naturalWidth
      srcHeight = img.naturalHeight
    }

    const plan = computeClientResizePlan({
      srcWidth,
      srcHeight,
      slot: options.slot,
      fitMode: options.fitMode ?? 'cover',
      focalX: options.focalX ?? 50,
      focalY: options.focalY ?? 50,
    })

    const canvas = document.createElement('canvas')
    canvas.width = plan.outputWidth
    canvas.height = plan.outputHeight
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      throw new Error('Could not prepare image canvas in this browser.')
    }

    if (plan.fitMode === 'contain-blur') {
      // Deep botanical backdrop + subtle blurred fill of the same photo, then crisp centered photo.
      ctx.fillStyle = '#0e2d24'
      ctx.fillRect(0, 0, plan.outputWidth, plan.outputHeight)

      const bgCrop = computeCoverCropRect(srcWidth, srcHeight, plan.outputWidth / plan.outputHeight, 50, 50)
      ctx.save()
      ctx.filter = 'blur(26px) brightness(0.68) saturate(1.12)'
      const pad = Math.round(Math.max(plan.outputWidth, plan.outputHeight) * 0.08)
      ctx.drawImage(
        source,
        bgCrop.x,
        bgCrop.y,
        bgCrop.width,
        bgCrop.height,
        -pad,
        -pad,
        plan.outputWidth + pad * 2,
        plan.outputHeight + pad * 2
      )
      ctx.restore()

      // Soft shadow under the crisp centered photograph
      ctx.save()
      ctx.shadowColor = 'rgba(4, 18, 14, 0.45)'
      ctx.shadowBlur = 24
      ctx.shadowOffsetY = 8
      ctx.fillStyle = '#0e2d24'
      ctx.fillRect(plan.destRect.x, plan.destRect.y, plan.destRect.width, plan.destRect.height)
      ctx.restore()

      drawSteppedRegion(source, plan.srcRect, canvas, plan.destRect)
    } else {
      ctx.fillStyle = '#113329'
      ctx.fillRect(0, 0, plan.outputWidth, plan.outputHeight)
      drawSteppedRegion(source, plan.srcRect, canvas, plan.destRect)
    }

    const q = options.quality ?? DEFAULT_WEBP_QUALITY
    let blob = await canvasToBlob(canvas, 'image/webp', q)
    let format: 'webp' | 'jpeg' = 'webp'

    if (!blob || blob.type !== 'image/webp') {
      blob = await canvasToBlob(canvas, 'image/jpeg', options.quality ?? DEFAULT_JPEG_QUALITY)
      format = 'jpeg'
    }

    canvas.width = 0
    canvas.height = 0

    if (!blob) {
      throw new Error('Could not encode resized photo in this browser.')
    }

    const optimizedFile = new File(
      [blob],
      replaceFileExtension(file.name, format === 'webp' ? 'webp' : 'jpg'),
      { type: format === 'webp' ? 'image/webp' : 'image/jpeg', lastModified: Date.now() }
    )

    return {
      file: optimizedFile,
      originalWidth: srcWidth,
      originalHeight: srcHeight,
      originalBytes: file.size,
      width: plan.outputWidth,
      height: plan.outputHeight,
      bytes: optimizedFile.size,
      fitMode: plan.fitMode,
      format,
    }
  } finally {
    bitmap?.close()
    URL.revokeObjectURL(objectUrl)
  }
}

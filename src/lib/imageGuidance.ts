export type ImageSlotKind = 'tour-cover' | 'tour-gallery' | 'hero' | 'story'

export interface ImageSlotSpec {
  kind: ImageSlotKind
  label: string
  recommendedWidth: number
  recommendedHeight: number
  minWidth: number
  minHeight: number
  aspectLabel: string
  aspectCss: string
  orientation: 'landscape' | 'portrait'
  formatsLabel: string
  summary: string
}

export const IMAGE_SLOT_SPECS: Record<ImageSlotKind, ImageSlotSpec> = {
  'tour-cover': {
    kind: 'tour-cover',
    label: 'Tour cover card',
    recommendedWidth: 1600,
    recommendedHeight: 1200,
    minWidth: 1200,
    minHeight: 900,
    aspectLabel: '4:3 landscape',
    aspectCss: '4 / 3',
    orientation: 'landscape',
    formatsLabel: 'Auto-resized to crisp 4:3 WebP in browser (0 transformation credits)',
    summary: 'Target: 1600 × 1200 px (4:3 landscape) · Any quality photo resized & fitted in your browser',
  },
  'tour-gallery': {
    kind: 'tour-gallery',
    label: 'Tour detail gallery',
    recommendedWidth: 1600,
    recommendedHeight: 1000,
    minWidth: 1200,
    minHeight: 750,
    aspectLabel: '16:10 widescreen',
    aspectCss: '16 / 10',
    orientation: 'landscape',
    formatsLabel: 'Auto-resized to crisp 16:10 WebP in browser (0 transformation credits)',
    summary: 'Target: 1600 × 1000 px (16:10 landscape) · Any photo resized cleanly before upload',
  },
  hero: {
    kind: 'hero',
    label: 'Homepage hero backdrop',
    recommendedWidth: 1920,
    recommendedHeight: 1080,
    minWidth: 1440,
    minHeight: 810,
    aspectLabel: '16:9 widescreen',
    aspectCss: '16 / 9',
    orientation: 'landscape',
    formatsLabel: 'Auto-resized to crisp 16:9 WebP in browser (0 transformation credits)',
    summary: 'Target: 1920 × 1080 px (16:9 widescreen) · Any photo resized cleanly before upload',
  },
  story: {
    kind: 'story',
    label: 'Our Story portrait arch',
    recommendedWidth: 1000,
    recommendedHeight: 1250,
    minWidth: 800,
    minHeight: 1000,
    aspectLabel: '4:5 portrait',
    aspectCss: '4 / 5',
    orientation: 'portrait',
    formatsLabel: 'Auto-resized to crisp 4:5 WebP in browser (0 transformation credits)',
    summary: 'Target: 1000 × 1250 px (4:5 portrait) · Any photo resized cleanly before upload',
  },
}

export interface ImageDimensionFeedback {
  status: 'optimal' | 'warn'
  dimensionsText: string
  message: string
}

export function evaluateImageDimensions(
  slot: ImageSlotKind,
  width: number,
  height: number
): ImageDimensionFeedback {
  const spec = IMAGE_SLOT_SPECS[slot]
  const safeW = Math.max(0, Math.round(width))
  const safeH = Math.max(0, Math.round(height))
  const dimensionsText = `${safeW} × ${safeH} px`

  if (safeW <= 0 || safeH <= 0) {
    return {
      status: 'warn',
      dimensionsText: 'Unknown size',
      message: 'Could not detect image dimensions.',
    }
  }

  if (safeW < spec.minWidth || safeH < spec.minHeight) {
    return {
      status: 'warn',
      dimensionsText,
      message: `${dimensionsText} is below the recommended ${spec.minWidth} × ${spec.minHeight} px minimum and may look soft on large displays.`,
    }
  }

  if (spec.orientation === 'landscape' && safeH > safeW * 1.02) {
    return {
      status: 'warn',
      dimensionsText,
      message: `${dimensionsText} is portrait-oriented — horizontal photos fit ${spec.label.toLowerCase()} frames best. Adjust the focal point below so key details stay visible.`,
    }
  }

  if (spec.orientation === 'portrait' && safeW > safeH * 1.25) {
    return {
      status: 'warn',
      dimensionsText,
      message: `${dimensionsText} is wide landscape in a vertical frame — edges will crop gently around the center.`,
    }
  }

  return {
    status: 'optimal',
    dimensionsText,
    message: `${dimensionsText} — crisp quality and framing match.`,
  }
}

function keywordToPercent(token: string, axis: 'x' | 'y'): number | null {
  const clean = token.trim().toLowerCase()
  if (clean.endsWith('%')) {
    const num = Number(clean.slice(0, -1))
    return Number.isFinite(num) ? Math.max(0, Math.min(100, num)) : null
  }
  if (clean === 'center') return 50
  if (axis === 'x') {
    if (clean === 'left') return 15
    if (clean === 'right') return 85
  } else {
    if (clean === 'top') return 15
    if (clean === 'bottom') return 85
  }
  return null
}

export function parseObjectPosition(position?: string): { x: number; y: number } {
  if (!position || typeof position !== 'string') return { x: 50, y: 50 }
  const parts = position.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return { x: 50, y: 50 }
  const x = keywordToPercent(parts[0], 'x') ?? 50
  const y = parts.length > 1 ? (keywordToPercent(parts[1], 'y') ?? 50) : 50
  return { x, y }
}

export function formatObjectPosition(x: number, y: number): string {
  const clampedX = Math.max(0, Math.min(100, Math.round(x)))
  const clampedY = Math.max(0, Math.min(100, Math.round(y)))
  return `${clampedX}% ${clampedY}%`
}

export const COVER_FRAMING_PRESETS = [
  { label: 'Top', value: '50% 20%' },
  { label: 'Center', value: '50% 50%' },
  { label: 'Upper right', value: '64% 38%' },
  { label: 'Center right', value: '64% 52%' },
  { label: 'Bottom', value: '50% 80%' },
] as const

export type AllowedImageFormat = 'jpeg' | 'png' | 'webp' | 'avif'

export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
])

export const ALLOWED_IMAGE_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.avif',
])

export const ALLOWED_CLOUDINARY_FORMATS = new Set([
  'jpg',
  'jpeg',
  'png',
  'webp',
  'avif',
])

const DANGEROUS_SEGMENT_EXTENSIONS = new Set([
  'js',
  'mjs',
  'cjs',
  'ts',
  'tsx',
  'jsx',
  'html',
  'htm',
  'xhtml',
  'svg',
  'svgz',
  'xml',
  'php',
  'phtml',
  'php3',
  'php4',
  'php5',
  'phar',
  'asp',
  'aspx',
  'jsp',
  'sh',
  'bash',
  'zsh',
  'exe',
  'dll',
  'bat',
  'cmd',
  'ps1',
  'py',
  'rb',
  'pl',
  'cgi',
  'jar',
  'wasm',
  'htaccess',
])

const SCRIPT_SIGNATURES = [
  '<script',
  '<!doctype',
  '<html',
  '<svg',
  '<?php',
  '<?xml',
  'javascript:',
  '#!/',
  'data:text/html',
]

function asciiSlice(bytes: Uint8Array, start: number, end: number): string {
  const slice = bytes.subarray(start, Math.min(end, bytes.length))
  let out = ''
  for (let i = 0; i < slice.length; i++) {
    out += String.fromCharCode(slice[i])
  }
  return out
}

export function validateImageFileName(filename: string): { ok: true } | { ok: false; error: string } {
  const clean = filename.trim()
  if (!clean) {
    return { ok: false, error: 'Missing file name.' }
  }
  if (clean.includes('\0') || clean.includes('/') || clean.includes('\\')) {
    return { ok: false, error: 'Invalid file name.' }
  }

  const lower = clean.toLowerCase()
  const lastDot = lower.lastIndexOf('.')
  if (lastDot <= 0) {
    return { ok: false, error: 'Only JPG, PNG, WebP, or AVIF photo files are allowed.' }
  }

  const finalExt = lower.slice(lastDot)
  if (!ALLOWED_IMAGE_EXTENSIONS.has(finalExt)) {
    return { ok: false, error: 'Scripts, SVG, HTML, and non-image files cannot be uploaded. Choose a JPG, PNG, WebP, or AVIF photo.' }
  }

  // Block disguised double extensions such as "shell.php.jpg" or "xss.svg.png".
  const segments = lower.split('.').slice(1, -1)
  for (const seg of segments) {
    if (DANGEROUS_SEGMENT_EXTENSIONS.has(seg)) {
      return { ok: false, error: 'This file name contains a blocked script or executable extension.' }
    }
  }

  return { ok: true }
}

export function detectImageFormatFromBytes(bytes: Uint8Array): AllowedImageFormat | null {
  if (bytes.length < 4) return null

  // Reject executable headers (ELF, PE/MZ) immediately.
  if (bytes[0] === 0x7f && bytes[1] === 0x45 && bytes[2] === 0x4c && bytes[3] === 0x46) return null
  if (bytes[0] === 0x4d && bytes[1] === 0x5a) return null

  // Reject script / SVG / HTML / XML payloads disguised with image MIME types.
  const textHead = asciiSlice(bytes, 0, 64).trimStart().toLowerCase()
  for (const marker of SCRIPT_SIGNATURES) {
    if (textHead.startsWith(marker) || textHead.includes('<script') || textHead.includes('<?php')) {
      return null
    }
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'jpeg'
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'png'
  }

  // WebP: RIFF....WEBP
  if (
    bytes.length >= 12 &&
    asciiSlice(bytes, 0, 4) === 'RIFF' &&
    asciiSlice(bytes, 8, 12) === 'WEBP'
  ) {
    return 'webp'
  }

  // AVIF: ....ftypavif or ....ftypavis (or mif1/msf1 with avif compatible brand)
  if (bytes.length >= 12 && asciiSlice(bytes, 4, 8) === 'ftyp') {
    const brand = asciiSlice(bytes, 8, 12).toLowerCase()
    if (brand === 'avif' || brand === 'avis') {
      return 'avif'
    }
    if (brand === 'mif1' || brand === 'msf1') {
      const rest = asciiSlice(bytes, 16, 48).toLowerCase()
      if (rest.includes('avif') || rest.includes('avis')) {
        return 'avif'
      }
    }
  }

  return null
}

function mimeToFormat(mime: string): AllowedImageFormat | null {
  switch (mime.trim().toLowerCase()) {
    case 'image/jpeg':
      return 'jpeg'
    case 'image/png':
      return 'png'
    case 'image/webp':
      return 'webp'
    case 'image/avif':
      return 'avif'
    default:
      return null
  }
}

export function validateImageUploadMeta(input: {
  name: string
  type: string
  size: number
  headerBytes: Uint8Array
  maxBytes: number
}): { ok: true; format: AllowedImageFormat } | { ok: false; error: string } {
  const nameCheck = validateImageFileName(input.name)
  if (!nameCheck.ok) return nameCheck

  const declaredFormat = mimeToFormat(input.type)
  if (!declaredFormat || !ALLOWED_IMAGE_MIME_TYPES.has(input.type.trim().toLowerCase())) {
    return { ok: false, error: 'Please choose a JPG, PNG, WebP, or AVIF photo from your device.' }
  }

  if (input.size <= 0) {
    return { ok: false, error: 'Selected file is empty.' }
  }

  if (input.size > input.maxBytes) {
    return {
      ok: false,
      error: `Photo is too large (max ${Math.round(input.maxBytes / (1024 * 1024))} MB).`,
    }
  }

  const detectedFormat = detectImageFormatFromBytes(input.headerBytes)
  if (!detectedFormat) {
    return { ok: false, error: 'This file does not look like a valid photo. Script or disguised files are blocked.' }
  }

  if (detectedFormat !== declaredFormat) {
    return { ok: false, error: 'File contents do not match the selected image format.' }
  }

  return { ok: true, format: detectedFormat }
}

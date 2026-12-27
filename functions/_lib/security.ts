import type { CloudflareEnv, KVNamespaceLike } from './env.ts'
import { getConfiguredOrigins } from './env.ts'

export function jsonResponse(
  status: number,
  payload: Record<string, unknown>,
  options?: {
    corsOrigin?: string | null
    allowCredentials?: boolean
    vary?: string
    extraHeaders?: Record<string, string>
  }
): Response {
  const headers = new Headers()
  headers.set('Content-Type', 'application/json; charset=utf-8')
  headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, private')
  headers.set('Pragma', 'no-cache')
  headers.set('Expires', '0')
  headers.set('Surrogate-Control', 'no-store')
  headers.set('Vary', options?.vary ?? 'Authorization, X-Admin-2FA-Token, Origin')
  headers.set('X-Content-Type-Options', 'nosniff')
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
  headers.set(
    'Content-Security-Policy',
    "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
  )

  if (options?.corsOrigin) {
    headers.set('Access-Control-Allow-Origin', options.corsOrigin)
    if (options.allowCredentials) {
      headers.set('Access-Control-Allow-Credentials', 'true')
    }
  }
  if (options?.extraHeaders) {
    for (const [k, v] of Object.entries(options.extraHeaders)) {
      headers.set(k, v)
    }
  }
  return new Response(JSON.stringify(payload), { status, headers })
}

export function optionsResponse(
  request: Request,
  env: CloudflareEnv,
  allowedMethods: readonly string[],
  allowedHeaders: string,
  allowCredentials: boolean
): Response {
  const corsOrigin = resolveAllowedCorsOrigin(request, env)
  if (!corsOrigin) {
    return jsonResponse(
      403,
      { ok: false, errorCode: 'FORBIDDEN_ORIGIN', error: 'Cross-origin preflight blocked.' },
      { allowCredentials: false }
    )
  }
  const headers = new Headers()
  headers.set('Access-Control-Allow-Origin', corsOrigin)
  if (allowCredentials) {
    headers.set('Access-Control-Allow-Credentials', 'true')
  }
  headers.set('Access-Control-Allow-Methods', allowedMethods.join(', '))
  headers.set('Access-Control-Allow-Headers', allowedHeaders)
  headers.set('Access-Control-Max-Age', '600')
  headers.set('Vary', 'Origin, Access-Control-Request-Method, Access-Control-Request-Headers')
  return new Response(null, { status: 204, headers })
}

export function methodNotAllowedResponse(
  request: Request,
  env: CloudflareEnv,
  allowedMethods: readonly string[],
  allowCredentials: boolean
): Response {
  return jsonResponse(
    405,
    {
      ok: false,
      errorCode: 'METHOD_NOT_ALLOWED',
      error: `Method ${request.method.toUpperCase()} is not allowed for this endpoint. Use ${allowedMethods.join(', ')}.`,
    },
    {
      corsOrigin: resolveAllowedCorsOrigin(request, env),
      allowCredentials,
      extraHeaders: { Allow: allowedMethods.join(', ') },
    }
  )
}

function normalizeOriginEntry(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed || trimmed.includes('*')) return null
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
    return parsed.origin.toLowerCase()
  } catch {
    return null
  }
}

function firstHost(request: Request): string {
  try {
    const urlHost = new URL(request.url).host.toLowerCase()
    if (urlHost) return urlHost
  } catch {
    // Fall back to Host header below if request.url is malformed.
  }
  const host = request.headers.get('host')?.split(',')[0]?.trim()
  return host ? host.toLowerCase() : ''
}

export function resolveAllowedCorsOrigin(request: Request, env: CloudflareEnv): string | null {
  const originHeader = request.headers.get('origin')?.split(',')[0]?.trim() ?? ''
  if (!originHeader || originHeader.toLowerCase() === 'null' || originHeader.includes('*')) {
    return null
  }

  let parsed: URL
  try {
    parsed = new URL(originHeader)
  } catch {
    return null
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null
  }

  const expectedHost = firstHost(request)
  if (expectedHost && parsed.host.toLowerCase() === expectedHost) {
    return parsed.origin
  }

  const allowedOrigins = new Set<string>()
  for (const entry of getConfiguredOrigins(env)) {
    const normalized = normalizeOriginEntry(entry)
    if (normalized) allowedOrigins.add(normalized)
  }
  return allowedOrigins.has(parsed.origin.toLowerCase()) ? parsed.origin : null
}

export function isAllowedRequestOrigin(
  request: Request,
  env: CloudflareEnv,
  options?: { requireOriginHeader?: boolean }
): boolean {
  const secFetchSite = request.headers.get('sec-fetch-site')?.split(',')[0]?.trim().toLowerCase() ?? ''
  if (secFetchSite === 'cross-site') {
    return false
  }

  const expectedHost = firstHost(request)
  const allowedOrigins = new Set<string>()
  for (const entry of getConfiguredOrigins(env)) {
    const normalized = normalizeOriginEntry(entry)
    if (normalized) allowedOrigins.add(normalized)
  }

  const originHeader = request.headers.get('origin')?.split(',')[0]?.trim() ?? ''
  if (originHeader) {
    if (originHeader.toLowerCase() === 'null' || originHeader.includes('*')) return false
    try {
      const parsed = new URL(originHeader)
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false
      if (expectedHost && parsed.host.toLowerCase() === expectedHost) return true
      return allowedOrigins.has(parsed.origin.toLowerCase())
    } catch {
      return false
    }
  }

  const refererHeader = request.headers.get('referer')?.split(',')[0]?.trim() ?? ''
  if (refererHeader) {
    try {
      const parsed = new URL(refererHeader)
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false
      if (expectedHost && parsed.host.toLowerCase() === expectedHost) return true
      return allowedOrigins.has(parsed.origin.toLowerCase())
    } catch {
      return false
    }
  }

  if (options?.requireOriginHeader) {
    return false
  }
  return true
}

export function resolveClientIp(request: Request): string {
  const cfIp = request.headers.get('cf-connecting-ip')?.trim()
  if (cfIp) return cfIp.slice(0, 64)
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')
  const lastHop = forwarded && forwarded.length > 0 ? forwarded[forwarded.length - 1].trim() : ''
  if (lastHop) return lastHop.slice(0, 64)
  return 'unknown'
}

export function getBearerToken(request: Request): string | null {
  const header = request.headers.get('authorization')
  if (!header) return null
  const match = header.match(/^Bearer\s+(\S+)$/i)
  return match ? match[1] : null
}

export function getAdmin2faToken(request: Request): string | null {
  const header = request.headers.get('x-admin-2fa-token')?.trim() ?? ''
  return header.length > 0 ? header : null
}

export async function readJsonBody(request: Request, maxBytes: number): Promise<Record<string, unknown>> {
  const contentLengthHeader = request.headers.get('content-length')
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader)
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new Error('BODY_TOO_LARGE')
    }
  }
  const reader = request.body?.getReader()
  if (!reader) {
    return {}
  }
  const chunks: Uint8Array[] = []
  let total = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > maxBytes) {
      await reader.cancel().catch(() => {})
      throw new Error('BODY_TOO_LARGE')
    }
    chunks.push(value)
  }
  if (total === 0) return {}
  const merged = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.byteLength
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(new TextDecoder().decode(merged))
  } catch {
    throw new Error('INVALID_JSON')
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {}
  }
  return parsed as Record<string, unknown>
}

export interface RateLimitDecision {
  allowed: boolean
  retryAfterSec: number
}

const memoryRateHits = new Map<string, number[]>()

export async function checkRateLimit(
  kv: KVNamespaceLike | undefined,
  key: string,
  maxRequests: number,
  windowMs: number,
  now = Date.now()
): Promise<RateLimitDecision> {
  const safeKey = `rl:${key.trim().slice(0, 140) || 'unknown'}`
  if (kv) {
    try {
      const raw = await kv.get(safeKey)
      const parsed = raw ? (JSON.parse(raw) as unknown) : []
      const hits = Array.isArray(parsed)
        ? parsed.filter((ts): ts is number => typeof ts === 'number' && now - ts < windowMs)
        : []
      if (hits.length >= maxRequests) {
        const oldest = hits[0]
        const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000))
        return { allowed: false, retryAfterSec }
      }
      hits.push(now)
      const ttlSec = Math.max(60, Math.ceil(windowMs / 1000) + 10)
      await kv.put(safeKey, JSON.stringify(hits), { expirationTtl: ttlSec })
      return { allowed: true, retryAfterSec: 0 }
    } catch {
      // Fall back to isolate-local memory if KV is momentarily unavailable.
    }
  }

  const current = (memoryRateHits.get(safeKey) ?? []).filter(ts => now - ts < windowMs)
  if (current.length >= maxRequests) {
    const oldest = current[0]
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000))
    memoryRateHits.set(safeKey, current)
    return { allowed: false, retryAfterSec }
  }
  current.push(now)
  memoryRateHits.set(safeKey, current)
  if (memoryRateHits.size > 5000) {
    for (const [k, list] of memoryRateHits.entries()) {
      const fresh = list.filter(ts => now - ts < windowMs)
      if (fresh.length === 0) memoryRateHits.delete(k)
      else memoryRateHits.set(k, fresh)
    }
  }
  return { allowed: true, retryAfterSec: 0 }
}

export function base64UrlEncodeBytes(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

export function base64UrlEncodeString(value: string): string {
  return base64UrlEncodeBytes(new TextEncoder().encode(value))
}

export function base64UrlDecodeBytes(segment: string): Uint8Array<ArrayBuffer> {
  const padded = segment.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - (segment.length % 4)) % 4)
  const binary = atob(padded)
  const buffer = new ArrayBuffer(binary.length)
  const view = new Uint8Array(buffer)
  for (let i = 0; i < binary.length; i++) {
    view[i] = binary.charCodeAt(i)
  }
  return view
}

export function base64UrlDecodeString(segment: string): string {
  return new TextDecoder().decode(base64UrlDecodeBytes(segment))
}

export function bytesToHex(bytes: Uint8Array): string {
  let hex = ''
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0')
  }
  return hex
}

export function timingSafeEqualStrings(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return diff === 0
}

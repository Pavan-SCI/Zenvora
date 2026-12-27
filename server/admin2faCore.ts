import crypto from 'node:crypto'

export const ADMIN_EMAIL = 'pavanwish2002@gmail.com'
export const OTP_LENGTH = 6
export const OTP_TTL_MS = 5 * 60 * 1000 // 5 minutes
export const OTP_RESEND_COOLDOWN_MS = 60 * 1000 // 60 seconds
export const OTP_MAX_ATTEMPTS = 5
export const OTP_RATE_WINDOW_MS = 15 * 60 * 1000 // 15 minutes
export const OTP_MAX_SENDS_PER_WINDOW = 5
export const SESSION_TTL_MS = 12 * 60 * 60 * 1000 // 12 hours

export interface OtpRecord {
  uid: string
  email: string
  codeHash: string
  createdAt: number
  expiresAt: number
  attempts: number
}

export interface SessionPayload {
  uid: string
  email: string
  iat: number
  exp: number
  jti: string
}

export interface IssueOtpResult {
  ok: boolean
  code?: string
  expiresAt?: number
  retryAfterSec?: number
  errorCode?: 'COOLDOWN' | 'RATE_LIMITED'
  error?: string
}

export interface VerifyOtpResult {
  ok: boolean
  sessionToken?: string
  expiresAt?: number
  attemptsRemaining?: number
  errorCode?: 'INVALID_FORMAT' | 'NO_CODE' | 'EXPIRED' | 'LOCKED' | 'WRONG_CODE'
  error?: string
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase()
}

export function getConfiguredAdminEmail(): string {
  return (
    process.env.ADMIN_EMAIL?.trim() ||
    process.env.VITE_ADMIN_EMAIL?.trim() ||
    ADMIN_EMAIL
  )
}

export function isAdminEmailAddress(email: string | null | undefined): boolean {
  if (!email) return false
  return normalizeEmail(email) === normalizeEmail(getConfiguredAdminEmail())
}

export function isValidOtpFormat(code: string): boolean {
  return /^\d{6}$/.test(code)
}

export function maskEmail(email: string): string {
  const clean = email.trim()
  const atIndex = clean.indexOf('@')
  if (atIndex <= 1) return clean
  const local = clean.slice(0, atIndex)
  const domain = clean.slice(atIndex + 1)
  if (local.length <= 2) return `${local[0]}•@${domain}`
  const visibleStart = local.slice(0, 2)
  const visibleEnd = local.slice(-1)
  const hiddenCount = Math.max(3, Math.min(6, local.length - 3))
  return `${visibleStart}${'•'.repeat(hiddenCount)}${visibleEnd}@${domain}`
}

export function generateOtpCode(): string {
  return crypto.randomInt(0, 1_000_000).toString().padStart(OTP_LENGTH, '0')
}

export function hashOtpCode(uid: string, code: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(`otp:${uid}:${code}`).digest('hex')
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false
  const bufA = Buffer.from(a, 'hex')
  const bufB = Buffer.from(b, 'hex')
  if (bufA.length !== bufB.length || bufA.length === 0) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

export function verifyOtpHash(uid: string, code: string, expectedHex: string, secret: string): boolean {
  if (!isValidOtpFormat(code)) return false
  const candidate = hashOtpCode(uid, code, secret)
  return timingSafeEqualHex(candidate, expectedHex)
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url')
}

function base64UrlDecode(input: string): string {
  return Buffer.from(input, 'base64url').toString('utf8')
}

export function signSessionToken(payload: SessionPayload, secret: string): string {
  const encoded = base64UrlEncode(JSON.stringify(payload))
  const sig = crypto.createHmac('sha256', secret).update(`sess:${encoded}`).digest('base64url')
  return `${encoded}.${sig}`
}

export function verifySessionToken(
  token: string,
  expectedUid: string,
  expectedEmail: string,
  secret: string,
  now = Date.now(),
  revokedJtis?: ReadonlySet<string>
): SessionPayload | null {
  if (!token || typeof token !== 'string') return null
  const parts = token.split('.')
  if (parts.length !== 2) return null
  const [encoded, sig] = parts
  if (!encoded || !sig) return null

  const expectedSig = crypto.createHmac('sha256', secret).update(`sess:${encoded}`).digest('base64url')
  const bufSig = Buffer.from(sig, 'utf8')
  const bufExpected = Buffer.from(expectedSig, 'utf8')
  if (bufSig.length !== bufExpected.length || !crypto.timingSafeEqual(bufSig, bufExpected)) {
    return null
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(base64UrlDecode(encoded))
  } catch {
    return null
  }
  if (!parsed || typeof parsed !== 'object') return null
  const record = parsed as Partial<SessionPayload>
  if (
    typeof record.uid !== 'string' ||
    typeof record.email !== 'string' ||
    typeof record.iat !== 'number' ||
    typeof record.exp !== 'number' ||
    typeof record.jti !== 'string'
  ) {
    return null
  }
  if (record.uid !== expectedUid) return null
  if (normalizeEmail(record.email) !== normalizeEmail(expectedEmail)) return null
  if (now >= record.exp) return null
  if (revokedJtis?.has(record.jti)) return null
  return record as SessionPayload
}

export function extractSessionJti(token: string, secret: string): string | null {
  if (!token || typeof token !== 'string') return null
  const parts = token.split('.')
  if (parts.length !== 2) return null
  const [encoded, sig] = parts
  if (!encoded || !sig) return null
  const expectedSig = crypto.createHmac('sha256', secret).update(`sess:${encoded}`).digest('base64url')
  const bufSig = Buffer.from(sig, 'utf8')
  const bufExpected = Buffer.from(expectedSig, 'utf8')
  if (bufSig.length !== bufExpected.length || !crypto.timingSafeEqual(bufSig, bufExpected)) {
    return null
  }
  try {
    const parsed = JSON.parse(base64UrlDecode(encoded)) as Partial<SessionPayload>
    return typeof parsed.jti === 'string' ? parsed.jti : null
  } catch {
    return null
  }
}

export class Admin2faStore {
  private readonly secret: string
  private readonly records = new Map<string, OtpRecord>()
  private readonly sendHistory = new Map<string, number[]>()
  private readonly revokedJtis = new Map<string, number>()

  constructor(secret?: string) {
    this.secret = secret && secret.trim().length >= 16 ? secret.trim() : crypto.randomBytes(32).toString('hex')
  }

  private static readonly MAX_STORE_ENTRIES = 1000

  private pruneExpired(now: number) {
    for (const [uid, record] of this.records.entries()) {
      if (now >= record.expiresAt) {
        this.records.delete(uid)
      }
    }
    for (const [uid, timestamps] of this.sendHistory.entries()) {
      const recent = timestamps.filter(ts => now - ts < OTP_RATE_WINDOW_MS)
      if (recent.length === 0) this.sendHistory.delete(uid)
      else this.sendHistory.set(uid, recent)
    }
    for (const [jti, exp] of this.revokedJtis.entries()) {
      if (now >= exp) this.revokedJtis.delete(jti)
    }
    this.capMapSize(this.records)
    this.capMapSize(this.sendHistory)
    this.capMapSize(this.revokedJtis)
  }

  private capMapSize<K, V>(map: Map<K, V>) {
    while (map.size > Admin2faStore.MAX_STORE_ENTRIES) {
      const oldestKey = map.keys().next().value
      if (oldestKey === undefined) break
      map.delete(oldestKey)
    }
  }

  issueOtp(uid: string, email: string, now = Date.now(), forcedCode?: string): IssueOtpResult {
    this.pruneExpired(now)
    const existing = this.records.get(uid)
    if (existing && now - existing.createdAt < OTP_RESEND_COOLDOWN_MS) {
      const retryAfterSec = Math.ceil((OTP_RESEND_COOLDOWN_MS - (now - existing.createdAt)) / 1000)
      return {
        ok: false,
        retryAfterSec,
        errorCode: 'COOLDOWN',
        error: `Please wait ${retryAfterSec}s before requesting another code.`,
      }
    }

    const recentSends = (this.sendHistory.get(uid) ?? []).filter(ts => now - ts < OTP_RATE_WINDOW_MS)
    if (recentSends.length >= OTP_MAX_SENDS_PER_WINDOW) {
      const oldest = recentSends[0]
      const retryAfterSec = Math.max(1, Math.ceil((OTP_RATE_WINDOW_MS - (now - oldest)) / 1000))
      return {
        ok: false,
        retryAfterSec,
        errorCode: 'RATE_LIMITED',
        error: 'Too many verification codes requested. Please wait a few minutes and try again.',
      }
    }

    const code = forcedCode && isValidOtpFormat(forcedCode) ? forcedCode : generateOtpCode()
    const expiresAt = now + OTP_TTL_MS
    this.records.set(uid, {
      uid,
      email: normalizeEmail(email),
      codeHash: hashOtpCode(uid, code, this.secret),
      createdAt: now,
      expiresAt,
      attempts: 0,
    })
    recentSends.push(now)
    this.sendHistory.set(uid, recentSends)

    return { ok: true, code, expiresAt }
  }

  /** Roll back an issued OTP if the outbound email fails so the user can retry immediately. */
  rollbackOtp(uid: string, issuedAt: number) {
    const existing = this.records.get(uid)
    if (existing && Math.abs(existing.createdAt - issuedAt) < 10) {
      this.records.delete(uid)
    }
    const history = this.sendHistory.get(uid)
    if (history && history.length > 0) {
      history.pop()
      if (history.length === 0) this.sendHistory.delete(uid)
    }
  }

  verifyOtp(uid: string, email: string, rawCode: string, now = Date.now()): VerifyOtpResult {
    this.pruneExpired(now)
    const code = rawCode.trim()
    if (!isValidOtpFormat(code)) {
      return {
        ok: false,
        errorCode: 'INVALID_FORMAT',
        error: 'Enter the 6-digit verification code sent to your email.',
      }
    }

    const record = this.records.get(uid)
    if (!record) {
      return {
        ok: false,
        errorCode: 'NO_CODE',
        error: 'No active verification code found. Request a new code first.',
      }
    }
    if (now >= record.expiresAt) {
      this.records.delete(uid)
      return {
        ok: false,
        errorCode: 'EXPIRED',
        error: 'This verification code has expired. Please request a new code.',
      }
    }
    if (record.email !== normalizeEmail(email)) {
      this.records.delete(uid)
      return {
        ok: false,
        errorCode: 'NO_CODE',
        error: 'Verification session mismatch. Please request a new code.',
      }
    }

    if (!verifyOtpHash(uid, code, record.codeHash, this.secret)) {
      record.attempts += 1
      const remaining = Math.max(0, OTP_MAX_ATTEMPTS - record.attempts)
      if (remaining === 0) {
        this.records.delete(uid)
        return {
          ok: false,
          attemptsRemaining: 0,
          errorCode: 'LOCKED',
          error: 'Too many incorrect attempts. This code has been invalidated — request a new one.',
        }
      }
      return {
        ok: false,
        attemptsRemaining: remaining,
        errorCode: 'WRONG_CODE',
        error: `Incorrect code. ${remaining} ${remaining === 1 ? 'attempt' : 'attempts'} remaining.`,
      }
    }

    // Single-use: remove OTP immediately upon successful verification.
    this.records.delete(uid)
    const expiresAt = now + SESSION_TTL_MS
    const payload: SessionPayload = {
      uid,
      email: normalizeEmail(email),
      iat: now,
      exp: expiresAt,
      jti: crypto.randomUUID(),
    }
    const sessionToken = signSessionToken(payload, this.secret)
    return { ok: true, sessionToken, expiresAt }
  }

  validateSession(token: string, uid: string, email: string, now = Date.now()): SessionPayload | null {
    this.pruneExpired(now)
    const revokedSet = new Set(this.revokedJtis.keys())
    return verifySessionToken(token, uid, email, this.secret, now, revokedSet)
  }

  revokeSession(token: string, now = Date.now()) {
    this.pruneExpired(now)
    const jti = extractSessionJti(token, this.secret)
    if (jti) {
      this.revokedJtis.set(jti, now + SESSION_TTL_MS)
    }
  }
}

export interface RateLimitDecision {
  allowed: boolean
  retryAfterSec: number
}

/** Sliding-window in-memory IP rate limiter for API endpoint protection. */
export class IpRateLimiter {
  private readonly maxRequests: number
  private readonly windowMs: number
  private readonly hits = new Map<string, number[]>()

  constructor(maxRequests = 30, windowMs = 60_000) {
    this.maxRequests = maxRequests
    this.windowMs = windowMs
  }

  check(key: string, now = Date.now()): RateLimitDecision {
    const cleanKey = key.trim() || 'unknown'
    const current = (this.hits.get(cleanKey) ?? []).filter(ts => now - ts < this.windowMs)
    if (current.length >= this.maxRequests) {
      const oldest = current[0]
      const retryAfterSec = Math.max(1, Math.ceil((this.windowMs - (now - oldest)) / 1000))
      this.hits.set(cleanKey, current)
      return { allowed: false, retryAfterSec }
    }
    current.push(now)
    this.hits.set(cleanKey, current)

    // Periodically bound memory if many unique keys appear.
    if (this.hits.size > 5000) {
      for (const [k, list] of this.hits.entries()) {
        const fresh = list.filter(ts => now - ts < this.windowMs)
        if (fresh.length === 0) this.hits.delete(k)
        else this.hits.set(k, fresh)
      }
    }
    return { allowed: true, retryAfterSec: 0 }
  }
}

export interface RequestHeaderBag {
  host?: string | string[]
  'x-forwarded-host'?: string | string[]
  'x-forwarded-for'?: string | string[]
  'x-cloud-trace-context'?: string | string[]
  origin?: string | string[]
  referer?: string | string[]
  'sec-fetch-site'?: string | string[]
}

function firstHeaderValue(value: string | string[] | undefined): string {
  if (!value) return ''
  const raw = Array.isArray(value) ? value[0] : value
  return typeof raw === 'string' ? raw.split(',')[0].trim() : ''
}

function lastHeaderValue(value: string | string[] | undefined): string {
  if (!value) return ''
  const raw = Array.isArray(value) ? value[value.length - 1] : value
  if (typeof raw !== 'string') return ''
  const parts = raw.split(',').map(part => part.trim()).filter(Boolean)
  return parts.length > 0 ? parts[parts.length - 1] : ''
}

/**
 * Resolves the caller's IP address safely against X-Forwarded-For spoofing.
 * Only inspects the proxy-appended rightmost X-Forwarded-For hop when running
 * behind a trusted reverse proxy (e.g., Cloud Run or TRUST_PROXY=true).
 */
export function resolveClientIp(
  headers: RequestHeaderBag,
  remoteAddress: string | undefined,
  trustProxy = process.env.TRUST_PROXY === 'true' || Boolean(process.env.K_SERVICE) || Boolean(headers['x-cloud-trace-context'])
): string {
  if (trustProxy) {
    const forwardedIp = lastHeaderValue(headers['x-forwarded-for'])
    if (forwardedIp) return forwardedIp.slice(0, 64)
  }
  return (remoteAddress ?? '').trim().slice(0, 64) || 'unknown'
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

export const ROUTE_ALLOWED_METHODS: Record<string, readonly string[]> = {
  '/api/admin-2fa/config': ['GET'],
  '/api/admin-2fa/send': ['POST'],
  '/api/admin-2fa/verify': ['POST'],
  '/api/admin-2fa/status': ['POST'],
  '/api/admin-2fa/logout': ['POST'],
}

/**
 * Resolves the exact whitelisted Origin to echo for CORS.
 * Always rejects wildcards ('*'), 'null', and untrusted domains.
 */
export function resolveAllowedCorsOrigin(
  headers: RequestHeaderBag,
  extraAllowedOrigins: readonly string[] = [],
  trustProxy = process.env.TRUST_PROXY === 'true' || Boolean(process.env.K_SERVICE)
): string | null {
  const originHeader = firstHeaderValue(headers.origin)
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

  const expectedHost = (
    (trustProxy ? firstHeaderValue(headers['x-forwarded-host']) : '') ||
    firstHeaderValue(headers.host)
  ).toLowerCase()

  if (expectedHost && parsed.host.toLowerCase() === expectedHost) {
    return parsed.origin
  }

  const allowedOrigins = new Set<string>()
  for (const entry of extraAllowedOrigins) {
    const normalized = normalizeOriginEntry(entry)
    if (normalized) allowedOrigins.add(normalized)
  }

  if (allowedOrigins.has(parsed.origin.toLowerCase())) {
    return parsed.origin
  }
  return null
}

/**
 * Validates Origin, Referer, and Sec-Fetch-Site headers on state-changing requests
 * to block cross-site browser requests from untrusted domains.
 */
export function isAllowedRequestOrigin(
  headers: RequestHeaderBag,
  extraAllowedOrigins: readonly string[] = [],
  options?: { requireOriginHeader?: boolean; trustProxy?: boolean }
): boolean {
  const secFetchSite = firstHeaderValue(headers['sec-fetch-site']).toLowerCase()
  if (secFetchSite === 'cross-site') {
    return false
  }

  const trustProxy = options?.trustProxy ?? (process.env.TRUST_PROXY === 'true' || Boolean(process.env.K_SERVICE))
  const expectedHost = (
    (trustProxy ? firstHeaderValue(headers['x-forwarded-host']) : '') ||
    firstHeaderValue(headers.host)
  ).toLowerCase()

  const allowedOrigins = new Set<string>()
  for (const entry of extraAllowedOrigins) {
    const normalized = normalizeOriginEntry(entry)
    if (normalized) allowedOrigins.add(normalized)
  }

  const originHeader = firstHeaderValue(headers.origin)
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

  const refererHeader = firstHeaderValue(headers.referer)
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

  // No Origin/Referer header (e.g. non-browser CLI/server call); Bearer token auth still enforced.
  return true
}

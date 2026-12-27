import type { CloudflareEnv, KVNamespaceLike } from './env.ts'
import { normalizeEmail } from './env.ts'
import {
  base64UrlDecodeString,
  base64UrlEncodeBytes,
  base64UrlEncodeString,
  bytesToHex,
  timingSafeEqualStrings,
} from './security.ts'

export const OTP_LENGTH = 6
export const OTP_TTL_MS = 5 * 60 * 1000
export const OTP_RESEND_COOLDOWN_MS = 60 * 1000
export const OTP_MAX_ATTEMPTS = 5
export const OTP_RATE_WINDOW_MS = 15 * 60 * 1000
export const OTP_MAX_SENDS_PER_WINDOW = 5
export const SESSION_TTL_MS = 12 * 60 * 60 * 1000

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

/** Rejection-sampled CSPRNG 6-digit OTP to avoid modulo bias. */
export function generateOtpCode(): string {
  const range = 1_000_000
  const maxValid = Math.floor(0x1_0000_0000 / range) * range
  const buf = new Uint32Array(1)
  while (true) {
    crypto.getRandomValues(buf)
    if (buf[0] < maxValid) {
      return (buf[0] % range).toString().padStart(OTP_LENGTH, '0')
    }
  }
}

export function getAdmin2faSecret(env: CloudflareEnv): string | null {
  const raw = env.ADMIN_2FA_SECRET?.trim() ?? ''
  if (raw.length >= 16) return raw
  return null
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  const secretBytes = new TextEncoder().encode(secret)
  return crypto.subtle.importKey(
    'raw',
    secretBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )
}

export async function hmacSha256Bytes(secret: string, message: string): Promise<Uint8Array> {
  const key = await importHmacKey(secret)
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message))
  return new Uint8Array(signature)
}

export async function hashOtpCode(uid: string, code: string, secret: string): Promise<string> {
  const digest = await hmacSha256Bytes(secret, `otp:${uid}:${code}`)
  return bytesToHex(digest)
}

export async function signSessionToken(payload: SessionPayload, secret: string): Promise<string> {
  const encoded = base64UrlEncodeString(JSON.stringify(payload))
  const sigBytes = await hmacSha256Bytes(secret, `sess:${encoded}`)
  return `${encoded}.${base64UrlEncodeBytes(sigBytes)}`
}

export async function verifySessionToken(
  token: string,
  expectedUid: string,
  expectedEmail: string,
  secret: string,
  now = Date.now(),
  kv?: KVNamespaceLike
): Promise<SessionPayload | null> {
  if (!token || typeof token !== 'string') return null
  const parts = token.split('.')
  if (parts.length !== 2) return null
  const [encoded, sig] = parts
  if (!encoded || !sig) return null

  const expectedSigBytes = await hmacSha256Bytes(secret, `sess:${encoded}`)
  const expectedSig = base64UrlEncodeBytes(expectedSigBytes)
  if (!timingSafeEqualStrings(sig, expectedSig)) return null

  let parsed: unknown
  try {
    parsed = JSON.parse(base64UrlDecodeString(encoded))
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

  if (await isSessionRevoked(kv, record.jti, now)) return null
  return record as SessionPayload
}

const memoryOtp = new Map<string, OtpRecord>()
const memorySends = new Map<string, number[]>()
const memoryRevoked = new Map<string, number>()

async function getOtpRecord(kv: KVNamespaceLike | undefined, uid: string): Promise<OtpRecord | null> {
  if (kv) {
    const raw = await kv.get(`otp:${uid}`)
    if (!raw) return null
    try {
      return JSON.parse(raw) as OtpRecord
    } catch {
      return null
    }
  }
  return memoryOtp.get(uid) ?? null
}

async function putOtpRecord(kv: KVNamespaceLike | undefined, uid: string, record: OtpRecord): Promise<void> {
  if (kv) {
    await kv.put(`otp:${uid}`, JSON.stringify(record), { expirationTtl: Math.ceil(OTP_TTL_MS / 1000) + 30 })
    return
  }
  memoryOtp.set(uid, record)
}

async function deleteOtpRecord(kv: KVNamespaceLike | undefined, uid: string): Promise<void> {
  if (kv) {
    await kv.delete(`otp:${uid}`)
    return
  }
  memoryOtp.delete(uid)
}

async function getSendHistory(kv: KVNamespaceLike | undefined, uid: string): Promise<number[]> {
  if (kv) {
    const raw = await kv.get(`otp_sends:${uid}`)
    if (!raw) return []
    try {
      const parsed = JSON.parse(raw) as unknown
      return Array.isArray(parsed) ? parsed.filter((ts): ts is number => typeof ts === 'number') : []
    } catch {
      return []
    }
  }
  return memorySends.get(uid) ?? []
}

async function putSendHistory(kv: KVNamespaceLike | undefined, uid: string, timestamps: number[]): Promise<void> {
  if (kv) {
    if (timestamps.length === 0) {
      await kv.delete(`otp_sends:${uid}`)
    } else {
      await kv.put(`otp_sends:${uid}`, JSON.stringify(timestamps), {
        expirationTtl: Math.ceil(OTP_RATE_WINDOW_MS / 1000) + 30,
      })
    }
    return
  }
  if (timestamps.length === 0) memorySends.delete(uid)
  else memorySends.set(uid, timestamps)
}

async function isSessionRevoked(kv: KVNamespaceLike | undefined, jti: string, now: number): Promise<boolean> {
  if (kv) {
    return (await kv.get(`revoked:${jti}`)) !== null
  }
  const exp = memoryRevoked.get(jti)
  if (exp === undefined) return false
  if (now >= exp) {
    memoryRevoked.delete(jti)
    return false
  }
  return true
}

export async function issueOtp(
  kv: KVNamespaceLike | undefined,
  uid: string,
  email: string,
  secret: string,
  now = Date.now(),
  forcedCode?: string
): Promise<IssueOtpResult> {
  const existing = await getOtpRecord(kv, uid)
  if (existing && now - existing.createdAt < OTP_RESEND_COOLDOWN_MS) {
    const retryAfterSec = Math.ceil((OTP_RESEND_COOLDOWN_MS - (now - existing.createdAt)) / 1000)
    return {
      ok: false,
      retryAfterSec,
      errorCode: 'COOLDOWN',
      error: `Please wait ${retryAfterSec}s before requesting another code.`,
    }
  }

  const recentSends = (await getSendHistory(kv, uid)).filter(ts => now - ts < OTP_RATE_WINDOW_MS)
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
  const codeHash = await hashOtpCode(uid, code, secret)

  await putOtpRecord(kv, uid, {
    uid,
    email: normalizeEmail(email),
    codeHash,
    createdAt: now,
    expiresAt,
    attempts: 0,
  })
  recentSends.push(now)
  await putSendHistory(kv, uid, recentSends)

  return { ok: true, code, expiresAt }
}

export async function rollbackOtp(
  kv: KVNamespaceLike | undefined,
  uid: string,
  issuedAt: number
): Promise<void> {
  const existing = await getOtpRecord(kv, uid)
  if (existing && Math.abs(existing.createdAt - issuedAt) < 10) {
    await deleteOtpRecord(kv, uid)
  }
  const history = await getSendHistory(kv, uid)
  if (history.length > 0) {
    history.pop()
    await putSendHistory(kv, uid, history)
  }
}

export async function verifyOtp(
  kv: KVNamespaceLike | undefined,
  uid: string,
  email: string,
  rawCode: string,
  secret: string,
  now = Date.now()
): Promise<VerifyOtpResult> {
  const code = rawCode.trim()
  if (!isValidOtpFormat(code)) {
    return {
      ok: false,
      errorCode: 'INVALID_FORMAT',
      error: 'Enter the 6-digit verification code sent to your email.',
    }
  }

  const record = await getOtpRecord(kv, uid)
  if (!record) {
    return {
      ok: false,
      errorCode: 'NO_CODE',
      error: 'No active verification code found. Request a new code first.',
    }
  }
  if (now >= record.expiresAt) {
    await deleteOtpRecord(kv, uid)
    return {
      ok: false,
      errorCode: 'EXPIRED',
      error: 'This verification code has expired. Please request a new code.',
    }
  }
  if (record.email !== normalizeEmail(email)) {
    await deleteOtpRecord(kv, uid)
    return {
      ok: false,
      errorCode: 'NO_CODE',
      error: 'Verification session mismatch. Please request a new code.',
    }
  }

  const candidateHash = await hashOtpCode(uid, code, secret)
  if (!timingSafeEqualStrings(candidateHash, record.codeHash)) {
    const nextAttempts = record.attempts + 1
    const remaining = Math.max(0, OTP_MAX_ATTEMPTS - nextAttempts)
    if (remaining === 0) {
      await deleteOtpRecord(kv, uid)
      return {
        ok: false,
        attemptsRemaining: 0,
        errorCode: 'LOCKED',
        error: 'Too many incorrect attempts. This code has been invalidated — request a new one.',
      }
    }
    await putOtpRecord(kv, uid, { ...record, attempts: nextAttempts })
    return {
      ok: false,
      attemptsRemaining: remaining,
      errorCode: 'WRONG_CODE',
      error: `Incorrect code. ${remaining} ${remaining === 1 ? 'attempt' : 'attempts'} remaining.`,
    }
  }

  await deleteOtpRecord(kv, uid)
  const expiresAt = now + SESSION_TTL_MS
  const payload: SessionPayload = {
    uid,
    email: normalizeEmail(email),
    iat: now,
    exp: expiresAt,
    jti: crypto.randomUUID(),
  }
  const sessionToken = await signSessionToken(payload, secret)
  return { ok: true, sessionToken, expiresAt }
}

export async function revokeSession(
  kv: KVNamespaceLike | undefined,
  token: string,
  secret: string,
  now = Date.now()
): Promise<void> {
  if (!token || typeof token !== 'string') return
  const parts = token.split('.')
  if (parts.length !== 2) return
  const [encoded, sig] = parts
  if (!encoded || !sig) return
  const expectedSig = base64UrlEncodeBytes(await hmacSha256Bytes(secret, `sess:${encoded}`))
  if (!timingSafeEqualStrings(sig, expectedSig)) return
  try {
    const parsed = JSON.parse(base64UrlDecodeString(encoded)) as Partial<SessionPayload>
    if (typeof parsed.jti !== 'string') return
    if (kv) {
      await kv.put(`revoked:${parsed.jti}`, '1', { expirationTtl: Math.ceil(SESSION_TTL_MS / 1000) + 60 })
    } else {
      memoryRevoked.set(parsed.jti, now + SESSION_TTL_MS)
    }
  } catch {
    // Ignore malformed tokens on logout.
  }
}

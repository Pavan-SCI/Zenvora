import type { IncomingMessage, ServerResponse } from 'node:http'
import { IpRateLimiter, isAllowedRequestOrigin, resolveAllowedCorsOrigin, resolveClientIp } from './admin2faCore.ts'
import {
  BOOKING_NOTIFY_ROUTE,
  BookingAlertDedup,
  validateBookingAlertPayload,
  verifyBookingLockInFirestore,
} from './bookingAlertCore.ts'
import { getBookingEmailProviderStatus, sendBookingAlertEmail } from './emailSender.ts'
import { getFirebaseProjectId, verifyFirebaseIdToken } from './firebaseTokenVerifier.ts'

function getBearerToken(req: IncomingMessage): string | null {
  const header = req.headers.authorization
  if (!header || typeof header !== 'string') return null
  const match = header.match(/^Bearer\s+(\S+)$/i)
  return match ? match[1] : null
}

const MAX_BODY_BYTES = 8192
const alertIpLimiter = new IpRateLimiter(5, 60_000)
const referenceDedup = new BookingAlertDedup()

type NextFunction = () => void

function sendJson(res: ServerResponse, status: number, payload: Record<string, unknown>, extraHeaders?: Record<string, string>) {
  const body = JSON.stringify(payload)
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private')
  res.setHeader('Pragma', 'no-cache')
  res.setHeader('Expires', '0')
  res.setHeader('Surrogate-Control', 'no-store')
  res.setHeader('Vary', 'Authorization, Origin')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
  res.setHeader('Content-Security-Policy', "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      res.setHeader(k, v)
    }
  }
  res.end(body)
}

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let total = 0
    req.on('data', (chunk: Buffer) => {
      total += chunk.length
      if (total > MAX_BODY_BYTES) {
        reject(new Error('BODY_TOO_LARGE'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({})
        return
      }
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          resolve({})
          return
        }
        resolve(parsed as Record<string, unknown>)
      } catch {
        reject(new Error('INVALID_JSON'))
      }
    })
    req.on('error', reject)
  })
}

export function createBookingAlertMiddleware() {
  return async (req: IncomingMessage, res: ServerResponse, next: NextFunction) => {
    const rawUrl = req.url ?? ''
    const pathname = rawUrl.split('?')[0]
    if (pathname !== BOOKING_NOTIFY_ROUTE) {
      next()
      return
    }

    const configuredOrigins = [
      ...(process.env.ALLOWED_ORIGINS?.split(',') ?? []),
      process.env.APP_URL ?? '',
      process.env.VITE_SITE_URL ?? '',
    ].filter(origin => Boolean(origin.trim()) && !origin.includes('*'))

    const whitelistedOrigin = resolveAllowedCorsOrigin(req.headers, configuredOrigins)
    if (whitelistedOrigin) {
      res.setHeader('Access-Control-Allow-Origin', whitelistedOrigin)
    } else {
      res.removeHeader('Access-Control-Allow-Origin')
    }
    res.removeHeader('Access-Control-Allow-Credentials')

    const method = (req.method ?? 'GET').toUpperCase()
    const clientIp = resolveClientIp(req.headers, req.socket.remoteAddress)
    const rate = alertIpLimiter.check(clientIp)
    if (!rate.allowed) {
      sendJson(
        res,
        429,
        {
          ok: false,
          errorCode: 'RATE_LIMITED',
          retryAfterSec: rate.retryAfterSec,
          error: `Too many booking notifications. Please wait ${rate.retryAfterSec}s.`,
        },
        { 'Retry-After': String(rate.retryAfterSec) }
      )
      return
    }

    if (method === 'OPTIONS') {
      if (!whitelistedOrigin) {
        sendJson(res, 403, { ok: false, errorCode: 'FORBIDDEN_ORIGIN', error: 'Cross-origin preflight blocked.' })
        return
      }
      res.statusCode = 204
      res.setHeader('Access-Control-Allow-Methods', 'POST')
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type')
      res.setHeader('Access-Control-Max-Age', '600')
      res.setHeader('Vary', 'Origin, Access-Control-Request-Method, Access-Control-Request-Headers')
      res.end()
      return
    }

    if (method !== 'POST') {
      sendJson(
        res,
        405,
        { ok: false, errorCode: 'METHOD_NOT_ALLOWED', error: `Method ${method} is not allowed. Use POST.` },
        { Allow: 'POST' }
      )
      return
    }

    if (!isAllowedRequestOrigin(req.headers, configuredOrigins, { requireOriginHeader: true })) {
      sendJson(res, 403, { ok: false, errorCode: 'FORBIDDEN_ORIGIN', error: 'Cross-origin or missing-origin request blocked.' })
      return
    }

    const idToken = getBearerToken(req)
    if (!idToken) {
      sendJson(res, 401, { ok: false, errorCode: 'UNAUTHORIZED', error: 'Sign in required before submitting a booking notification.' })
      return
    }
    try {
      const verified = await verifyFirebaseIdToken(idToken)
      if (!verified) {
        sendJson(res, 401, { ok: false, errorCode: 'INVALID_TOKEN', error: 'Your sign-in session expired. Please sign in again.' })
        return
      }
    } catch {
      sendJson(res, 503, { ok: false, errorCode: 'AUTH_VERIFY_UNAVAILABLE', error: 'Unable to verify your sign-in session right now.' })
      return
    }

    let rawBody: Record<string, unknown>
    try {
      rawBody = await readJsonBody(req)
    } catch (err) {
      const msg = err instanceof Error && err.message === 'BODY_TOO_LARGE' ? 'Payload too large.' : 'Invalid JSON payload.'
      sendJson(res, 400, { ok: false, errorCode: 'BAD_REQUEST', error: msg })
      return
    }

    const validated = validateBookingAlertPayload(rawBody)
    if (!validated.ok) {
      sendJson(res, 400, { ok: false, errorCode: 'INVALID_FORMAT', error: validated.error })
      return
    }

    const lockVerification = await verifyBookingLockInFirestore({
      bookingId: validated.data.bookingId,
      lockId: validated.data.lockId,
      projectId: getFirebaseProjectId(),
    })
    if (!lockVerification.ok) {
      sendJson(res, lockVerification.status ?? 403, {
        ok: false,
        errorCode: lockVerification.errorCode ?? 'FORBIDDEN',
        error: lockVerification.error ?? 'Booking could not be verified.',
      })
      return
    }

    const emailStatus = getBookingEmailProviderStatus()
    if (!emailStatus.configured) {
      sendJson(res, 202, { ok: true, delivered: false, reason: 'EMAIL_NOT_CONFIGURED' })
      return
    }

    const dedupKey = validated.data.bookingId ? `id:${validated.data.bookingId}` : `ref:${validated.data.reference}`
    if (!referenceDedup.tryClaim(dedupKey)) {
      sendJson(res, 200, { ok: true, delivered: false, duplicate: true })
      return
    }

    try {
      await sendBookingAlertEmail(validated.data)
      sendJson(res, 200, { ok: true, delivered: true })
    } catch (err) {
      referenceDedup.release(dedupKey)
      console.error('[booking-alert] Failed to send booking alert email:', err instanceof Error ? err.message : 'Unknown error')
      sendJson(res, 502, { ok: false, errorCode: 'EMAIL_SEND_FAILED', error: 'Unable to send booking alert email.' })
    }
  }
}

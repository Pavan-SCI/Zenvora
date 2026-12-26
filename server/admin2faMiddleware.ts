import type { IncomingMessage, ServerResponse } from 'node:http'
import {
  Admin2faStore,
  IpRateLimiter,
  isAdminEmailAddress,
  isAllowedRequestOrigin,
  maskEmail,
  resolveAllowedCorsOrigin,
  resolveClientIp,
  ROUTE_ALLOWED_METHODS,
} from './admin2faCore.ts'
import { getEmailProviderStatus, sendAdminOtpEmail } from './emailSender.ts'
import { verifyFirebaseIdToken } from './firebaseTokenVerifier.ts'

const MAX_BODY_BYTES = 4096
const ipLimiter = new IpRateLimiter(30, 60_000)
const sensitiveActionLimiter = new IpRateLimiter(10, 60_000)

type NextFunction = () => void

function sendJson(res: ServerResponse, status: number, payload: Record<string, unknown>, extraHeaders?: Record<string, string>) {
  const body = JSON.stringify(payload)
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private')
  res.setHeader('Pragma', 'no-cache')
  res.setHeader('Expires', '0')
  res.setHeader('Surrogate-Control', 'no-store')
  res.setHeader('Vary', 'Authorization, X-Admin-2FA-Token, Origin')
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

function getBearerToken(req: IncomingMessage): string | null {
  const header = req.headers.authorization
  if (!header || typeof header !== 'string') return null
  const match = header.match(/^Bearer\s+(\S+)$/i)
  return match ? match[1] : null
}

function getAdmin2faToken(req: IncomingMessage): string | null {
  const header = req.headers['x-admin-2fa-token']
  if (!header) return null
  const raw = Array.isArray(header) ? header[0] : header
  return typeof raw === 'string' && raw.trim().length > 0 ? raw.trim() : null
}

async function requireVerifiedAdminUser(req: IncomingMessage, res: ServerResponse) {
  const idToken = getBearerToken(req)
  if (!idToken) {
    sendJson(res, 401, { ok: false, errorCode: 'UNAUTHORIZED', error: 'Sign in required before verifying your admin code.' })
    return null
  }
  let verified
  try {
    verified = await verifyFirebaseIdToken(idToken)
  } catch {
    sendJson(res, 503, { ok: false, errorCode: 'AUTH_VERIFY_UNAVAILABLE', error: 'Unable to verify your sign-in token right now. Please try again.' })
    return null
  }
  if (!verified) {
    sendJson(res, 401, { ok: false, errorCode: 'INVALID_TOKEN', error: 'Your sign-in session expired. Please sign in again.' })
    return null
  }
  if (!verified.emailVerified || !isAdminEmailAddress(verified.email)) {
    sendJson(res, 403, { ok: false, errorCode: 'FORBIDDEN', error: 'Two-step admin verification is only available for the authorized admin account.' })
    return null
  }
  return verified
}

export function createAdmin2faMiddleware() {
  const store = new Admin2faStore(process.env.ADMIN_2FA_SECRET)
  return async (req: IncomingMessage, res: ServerResponse, next: NextFunction) => {
    const rawUrl = req.url ?? ''
    const pathname = rawUrl.split('?')[0]
    if (!pathname.startsWith('/api/admin-2fa')) {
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
      res.setHeader('Access-Control-Allow-Credentials', 'true')
    } else {
      // Never emit wildcard '*' CORS or allow credentials for untrusted/wildcard origins.
      res.removeHeader('Access-Control-Allow-Origin')
      res.removeHeader('Access-Control-Allow-Credentials')
    }

    const allowedMethods = ROUTE_ALLOWED_METHODS[pathname]
    if (!allowedMethods) {
      sendJson(res, 404, { ok: false, errorCode: 'NOT_FOUND', error: 'Endpoint not found.' })
      return
    }

    const method = (req.method ?? 'GET').toUpperCase()
    const clientIp = resolveClientIp(req.headers, req.socket.remoteAddress)
    const rate = ipLimiter.check(clientIp)
    if (!rate.allowed) {
      sendJson(
        res,
        429,
        {
          ok: false,
          errorCode: 'RATE_LIMITED',
          retryAfterSec: rate.retryAfterSec,
          error: `Too many requests. Please wait ${rate.retryAfterSec}s before trying again.`,
        },
        { 'Retry-After': String(rate.retryAfterSec) }
      )
      return
    }

    if (method === 'OPTIONS') {
      if (!whitelistedOrigin) {
        sendJson(res, 403, {
          ok: false,
          errorCode: 'FORBIDDEN_ORIGIN',
          error: 'Cross-origin preflight blocked.',
        })
        return
      }
      res.statusCode = 204
      res.setHeader('Access-Control-Allow-Methods', allowedMethods.join(', '))
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-Admin-2FA-Token')
      res.setHeader('Access-Control-Max-Age', '600')
      res.setHeader('Vary', 'Origin, Access-Control-Request-Method, Access-Control-Request-Headers')
      res.end()
      return
    }

    if (!allowedMethods.includes(method)) {
      sendJson(
        res,
        405,
        {
          ok: false,
          errorCode: 'METHOD_NOT_ALLOWED',
          error: `Method ${method} is not allowed for this endpoint. Use ${allowedMethods.join(', ')}.`,
        },
        { Allow: allowedMethods.join(', ') }
      )
      return
    }

    if (method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE') {
      if (!isAllowedRequestOrigin(req.headers, configuredOrigins)) {
        sendJson(res, 403, {
          ok: false,
          errorCode: 'FORBIDDEN_ORIGIN',
          error: 'Cross-origin request blocked.',
        })
        return
      }
    }

    if (pathname === '/api/admin-2fa/config' && method === 'GET') {
      const status = getEmailProviderStatus()
      sendJson(res, 200, { ok: true, emailConfigured: status.configured, provider: status.provider })
      return
    }

    if (pathname === '/api/admin-2fa/logout' && method === 'POST') {
      const token = getAdmin2faToken(req)
      if (token) {
        store.revokeSession(token)
      }
      sendJson(res, 200, { ok: true })
      return
    }

    if (pathname === '/api/admin-2fa/status' && method === 'POST') {
      const adminUser = await requireVerifiedAdminUser(req, res)
      if (!adminUser) return
      const sessionToken = getAdmin2faToken(req)
      if (!sessionToken) {
        sendJson(res, 200, { ok: true, verified: false })
        return
      }
      const valid = store.validateSession(sessionToken, adminUser.uid, adminUser.email)
      sendJson(res, 200, {
        ok: true,
        verified: Boolean(valid),
        expiresAt: valid?.exp ?? null,
      })
      return
    }

    if (pathname === '/api/admin-2fa/send' && method === 'POST') {
      const actionRate = sensitiveActionLimiter.check(`send:${clientIp}`)
      if (!actionRate.allowed) {
        sendJson(
          res,
          429,
          {
            ok: false,
            errorCode: 'RATE_LIMITED',
            retryAfterSec: actionRate.retryAfterSec,
            error: `Too many verification code requests. Please wait ${actionRate.retryAfterSec}s.`,
          },
          { 'Retry-After': String(actionRate.retryAfterSec) }
        )
        return
      }
      const adminUser = await requireVerifiedAdminUser(req, res)
      if (!adminUser) return

      const emailStatus = getEmailProviderStatus()
      if (!emailStatus.configured) {
        sendJson(res, 503, {
          ok: false,
          errorCode: 'EMAIL_NOT_CONFIGURED',
          error: 'Email delivery is not configured yet. Add RESEND_API_KEY (or SMTP_HOST, SMTP_USER, SMTP_PASS) in server environment secrets to send verification codes.',
        })
        return
      }

      const issuedAt = Date.now()
      const issued = store.issueOtp(adminUser.uid, adminUser.email, issuedAt)
      if (!issued.ok || !issued.code) {
        sendJson(res, 429, {
          ok: false,
          errorCode: issued.errorCode ?? 'COOLDOWN',
          retryAfterSec: issued.retryAfterSec ?? 60,
          error: issued.error ?? 'Please wait before requesting another verification code.',
        })
        return
      }

      try {
        await sendAdminOtpEmail(adminUser.email, issued.code)
      } catch (err) {
        store.rollbackOtp(adminUser.uid, issuedAt)
        console.error('[admin-2fa] Failed to send OTP email:', err instanceof Error ? err.message : 'Unknown error')
        sendJson(res, 502, {
          ok: false,
          errorCode: 'EMAIL_SEND_FAILED',
          error: 'Could not send the verification email. Check your email provider credentials and try again.',
        })
        return
      }

      sendJson(res, 200, {
        ok: true,
        maskedEmail: maskEmail(adminUser.email),
        expiresAt: issued.expiresAt,
        resendAfterSec: 60,
      })
      return
    }

    if (pathname === '/api/admin-2fa/verify' && method === 'POST') {
      const actionRate = sensitiveActionLimiter.check(`verify:${clientIp}`)
      if (!actionRate.allowed) {
        sendJson(
          res,
          429,
          {
            ok: false,
            errorCode: 'RATE_LIMITED',
            retryAfterSec: actionRate.retryAfterSec,
            error: `Too many verification attempts. Please wait ${actionRate.retryAfterSec}s.`,
          },
          { 'Retry-After': String(actionRate.retryAfterSec) }
        )
        return
      }
      const adminUser = await requireVerifiedAdminUser(req, res)
      if (!adminUser) return

      let body: Record<string, unknown>
      try {
        body = await readJsonBody(req)
      } catch (err) {
        const message = err instanceof Error && err.message === 'BODY_TOO_LARGE' ? 'Request payload is too large.' : 'Invalid JSON payload.'
        sendJson(res, 400, { ok: false, errorCode: 'BAD_REQUEST', error: message })
        return
      }

      const bodyKeys = Object.keys(body)
      if (bodyKeys.some(key => key !== 'code') || typeof body.code !== 'string') {
        sendJson(res, 400, {
          ok: false,
          errorCode: 'INVALID_FORMAT',
          error: 'Invalid verification request payload. Provide only a 6-digit code string.',
        })
        return
      }
      const rawCode = body.code.trim()
      if (!/^\d{6}$/.test(rawCode)) {
        sendJson(res, 400, {
          ok: false,
          errorCode: 'INVALID_FORMAT',
          error: 'Enter the 6-digit verification code sent to your email.',
        })
        return
      }
      const result = store.verifyOtp(adminUser.uid, adminUser.email, rawCode)
      if (!result.ok || !result.sessionToken) {
        const status = result.errorCode === 'INVALID_FORMAT' ? 400 : result.errorCode === 'LOCKED' ? 429 : 401
        sendJson(res, status, {
          ok: false,
          errorCode: result.errorCode ?? 'WRONG_CODE',
          attemptsRemaining: result.attemptsRemaining,
          error: result.error ?? 'Invalid verification code.',
        })
        return
      }

      sendJson(res, 200, {
        ok: true,
        verified: true,
        sessionToken: result.sessionToken,
        expiresAt: result.expiresAt,
      })
      return
    }

    sendJson(res, 404, { ok: false, errorCode: 'NOT_FOUND', error: 'Endpoint not found.' })
  }
}

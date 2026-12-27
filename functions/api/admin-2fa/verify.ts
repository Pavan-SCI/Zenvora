import { getAdmin2faSecret, isValidOtpFormat, verifyOtp } from '../../_lib/admin2fa.ts'
import type { PagesFunctionContext } from '../../_lib/env.ts'
import { requireVerifiedAdminUser } from '../../_lib/firebaseAuth.ts'
import {
  checkRateLimit,
  isAllowedRequestOrigin,
  jsonResponse,
  methodNotAllowedResponse,
  optionsResponse,
  readJsonBody,
  resolveAllowedCorsOrigin,
  resolveClientIp,
} from '../../_lib/security.ts'

const ALLOWED_METHODS = ['POST'] as const
const MAX_BODY_BYTES = 4096

export async function onRequest(context: PagesFunctionContext): Promise<Response> {
  const { request, env } = context
  const method = request.method.toUpperCase()
  const corsOrigin = resolveAllowedCorsOrigin(request, env)
  const clientIp = resolveClientIp(request)

  const ipRate = await checkRateLimit(env.ZENVORA_KV, `2fa:${clientIp}`, 30, 60_000)
  if (!ipRate.allowed) {
    return jsonResponse(
      429,
      {
        ok: false,
        errorCode: 'RATE_LIMITED',
        retryAfterSec: ipRate.retryAfterSec,
        error: `Too many requests. Please wait ${ipRate.retryAfterSec}s before trying again.`,
      },
      { corsOrigin, allowCredentials: true, extraHeaders: { 'Retry-After': String(ipRate.retryAfterSec) } }
    )
  }

  if (method === 'OPTIONS') {
    return optionsResponse(request, env, ALLOWED_METHODS, 'Authorization, Content-Type, X-Admin-2FA-Token', true)
  }
  if (method !== 'POST') {
    return methodNotAllowedResponse(request, env, ALLOWED_METHODS, true)
  }
  if (!isAllowedRequestOrigin(request, env)) {
    return jsonResponse(
      403,
      { ok: false, errorCode: 'FORBIDDEN_ORIGIN', error: 'Cross-origin request blocked.' },
      { corsOrigin, allowCredentials: true }
    )
  }

  const actionRate = await checkRateLimit(env.ZENVORA_KV, `2fa-verify:${clientIp}`, 10, 60_000)
  if (!actionRate.allowed) {
    return jsonResponse(
      429,
      {
        ok: false,
        errorCode: 'RATE_LIMITED',
        retryAfterSec: actionRate.retryAfterSec,
        error: `Too many verification attempts. Please wait ${actionRate.retryAfterSec}s.`,
      },
      { corsOrigin, allowCredentials: true, extraHeaders: { 'Retry-After': String(actionRate.retryAfterSec) } }
    )
  }

  const authResult = await requireVerifiedAdminUser(request, env)
  if (!authResult.ok) return authResult.response
  const adminUser = authResult.user

  const secret = getAdmin2faSecret(env)
  if (!secret) {
    return jsonResponse(
      503,
      {
        ok: false,
        errorCode: 'SECRET_NOT_CONFIGURED',
        error: 'Two-step verification secret is missing. Add ADMIN_2FA_SECRET in Cloudflare Pages Variables and Secrets.',
      },
      { corsOrigin, allowCredentials: true }
    )
  }

  let body: Record<string, unknown>
  try {
    body = await readJsonBody(request, MAX_BODY_BYTES)
  } catch (err) {
    const message =
      err instanceof Error && err.message === 'BODY_TOO_LARGE'
        ? 'Request payload is too large.'
        : 'Invalid JSON payload.'
    return jsonResponse(400, { ok: false, errorCode: 'BAD_REQUEST', error: message }, { corsOrigin, allowCredentials: true })
  }

  const bodyKeys = Object.keys(body)
  if (bodyKeys.some(key => key !== 'code') || typeof body.code !== 'string') {
    return jsonResponse(
      400,
      {
        ok: false,
        errorCode: 'INVALID_FORMAT',
        error: 'Invalid verification request payload. Provide only a 6-digit code string.',
      },
      { corsOrigin, allowCredentials: true }
    )
  }

  const rawCode = body.code.trim()
  if (!isValidOtpFormat(rawCode)) {
    return jsonResponse(
      400,
      {
        ok: false,
        errorCode: 'INVALID_FORMAT',
        error: 'Enter the 6-digit verification code sent to your email.',
      },
      { corsOrigin, allowCredentials: true }
    )
  }

  const result = await verifyOtp(env.ZENVORA_KV, adminUser.uid, adminUser.email, rawCode, secret)
  if (!result.ok || !result.sessionToken) {
    const status = result.errorCode === 'INVALID_FORMAT' ? 400 : result.errorCode === 'LOCKED' ? 429 : 401
    return jsonResponse(
      status,
      {
        ok: false,
        errorCode: result.errorCode ?? 'WRONG_CODE',
        attemptsRemaining: result.attemptsRemaining,
        error: result.error ?? 'Invalid verification code.',
      },
      { corsOrigin, allowCredentials: true }
    )
  }

  return jsonResponse(
    200,
    {
      ok: true,
      verified: true,
      sessionToken: result.sessionToken,
      expiresAt: result.expiresAt,
    },
    { corsOrigin, allowCredentials: true }
  )
}

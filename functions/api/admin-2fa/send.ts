import { getAdmin2faSecret, issueOtp, maskEmail, rollbackOtp } from '../../_lib/admin2fa.ts'
import type { PagesFunctionContext } from '../../_lib/env.ts'
import { requireVerifiedAdminUser } from '../../_lib/firebaseAuth.ts'
import { isResendConfigured, sendAdminOtpEmail } from '../../_lib/resendEmail.ts'
import {
  checkRateLimit,
  isAllowedRequestOrigin,
  jsonResponse,
  methodNotAllowedResponse,
  optionsResponse,
  resolveAllowedCorsOrigin,
  resolveClientIp,
} from '../../_lib/security.ts'

const ALLOWED_METHODS = ['POST'] as const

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

  const actionRate = await checkRateLimit(env.ZENVORA_KV, `2fa-send:${clientIp}`, 10, 60_000)
  if (!actionRate.allowed) {
    return jsonResponse(
      429,
      {
        ok: false,
        errorCode: 'RATE_LIMITED',
        retryAfterSec: actionRate.retryAfterSec,
        error: `Too many verification code requests. Please wait ${actionRate.retryAfterSec}s.`,
      },
      { corsOrigin, allowCredentials: true, extraHeaders: { 'Retry-After': String(actionRate.retryAfterSec) } }
    )
  }

  const authResult = await requireVerifiedAdminUser(request, env)
  if (!authResult.ok) return authResult.response
  const adminUser = authResult.user

  if (!isResendConfigured(env)) {
    return jsonResponse(
      503,
      {
        ok: false,
        errorCode: 'EMAIL_NOT_CONFIGURED',
        error: 'Email delivery is not configured yet. Add RESEND_API_KEY in Cloudflare Pages Variables and Secrets to send verification codes.',
      },
      { corsOrigin, allowCredentials: true }
    )
  }

  const secret = getAdmin2faSecret(env)
  if (!secret) {
    return jsonResponse(
      503,
      {
        ok: false,
        errorCode: 'SECRET_NOT_CONFIGURED',
        error: 'Two-step verification secret is missing. Add ADMIN_2FA_SECRET (at least 16 random characters) in Cloudflare Pages Variables and Secrets.',
      },
      { corsOrigin, allowCredentials: true }
    )
  }

  const issuedAt = Date.now()
  const issued = await issueOtp(env.ZENVORA_KV, adminUser.uid, adminUser.email, secret, issuedAt)
  if (!issued.ok || !issued.code) {
    return jsonResponse(
      429,
      {
        ok: false,
        errorCode: issued.errorCode ?? 'COOLDOWN',
        retryAfterSec: issued.retryAfterSec ?? 60,
        error: issued.error ?? 'Please wait before requesting another verification code.',
      },
      { corsOrigin, allowCredentials: true }
    )
  }

  try {
    await sendAdminOtpEmail(env, adminUser.email, issued.code)
  } catch (err) {
    await rollbackOtp(env.ZENVORA_KV, adminUser.uid, issuedAt)
    console.error('[admin-2fa] Failed to send OTP email:', err instanceof Error ? err.message : 'Unknown error')
    return jsonResponse(
      502,
      {
        ok: false,
        errorCode: 'EMAIL_SEND_FAILED',
        error: 'Could not send the verification email. Check your Resend API key and sender domain, then try again.',
      },
      { corsOrigin, allowCredentials: true }
    )
  }

  return jsonResponse(
    200,
    {
      ok: true,
      maskedEmail: maskEmail(adminUser.email),
      expiresAt: issued.expiresAt,
      resendAfterSec: 60,
    },
    { corsOrigin, allowCredentials: true }
  )
}

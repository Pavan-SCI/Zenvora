import type { PagesFunctionContext } from '../../_lib/env.ts'
import { isResendConfigured } from '../../_lib/resendEmail.ts'
import {
  checkRateLimit,
  jsonResponse,
  methodNotAllowedResponse,
  optionsResponse,
  resolveAllowedCorsOrigin,
  resolveClientIp,
} from '../../_lib/security.ts'

const ALLOWED_METHODS = ['GET'] as const

export async function onRequest(context: PagesFunctionContext): Promise<Response> {
  const { request, env } = context
  const method = request.method.toUpperCase()

  const rate = await checkRateLimit(env.ZENVORA_KV, `2fa:${resolveClientIp(request)}`, 30, 60_000)
  if (!rate.allowed) {
    return jsonResponse(
      429,
      {
        ok: false,
        errorCode: 'RATE_LIMITED',
        retryAfterSec: rate.retryAfterSec,
        error: `Too many requests. Please wait ${rate.retryAfterSec}s before trying again.`,
      },
      {
        corsOrigin: resolveAllowedCorsOrigin(request, env),
        allowCredentials: true,
        extraHeaders: { 'Retry-After': String(rate.retryAfterSec) },
      }
    )
  }

  if (method === 'OPTIONS') {
    return optionsResponse(request, env, ALLOWED_METHODS, 'Authorization, Content-Type, X-Admin-2FA-Token', true)
  }
  if (method !== 'GET') {
    return methodNotAllowedResponse(request, env, ALLOWED_METHODS, true)
  }

  const configured = isResendConfigured(env)
  return jsonResponse(
    200,
    { ok: true, emailConfigured: configured, provider: configured ? 'resend' : null },
    { corsOrigin: resolveAllowedCorsOrigin(request, env), allowCredentials: true }
  )
}

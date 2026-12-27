import { getAdmin2faSecret, revokeSession } from '../../_lib/admin2fa.ts'
import type { PagesFunctionContext } from '../../_lib/env.ts'
import {
  checkRateLimit,
  getAdmin2faToken,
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

  const ipRate = await checkRateLimit(env.ZENVORA_KV, `2fa:${resolveClientIp(request)}`, 30, 60_000)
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

  const token = getAdmin2faToken(request)
  const secret = getAdmin2faSecret(env)
  if (token && secret) {
    await revokeSession(env.ZENVORA_KV, token, secret)
  }

  return jsonResponse(200, { ok: true }, { corsOrigin, allowCredentials: true })
}

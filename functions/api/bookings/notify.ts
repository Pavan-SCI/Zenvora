import {
  releaseBookingReference,
  tryClaimBookingReference,
  validateBookingAlertPayload,
  verifyBookingLockInFirestore,
} from '../../_lib/bookingAlert.ts'
import type { PagesFunctionContext } from '../../_lib/env.ts'
import { getFirebaseProjectId } from '../../_lib/env.ts'
import { verifyFirebaseIdToken } from '../../_lib/firebaseAuth.ts'
import { isBookingResendConfigured, sendBookingAlertEmail } from '../../_lib/resendEmail.ts'
import {
  checkRateLimit,
  getBearerToken,
  isAllowedRequestOrigin,
  jsonResponse,
  methodNotAllowedResponse,
  optionsResponse,
  readJsonBody,
  resolveAllowedCorsOrigin,
  resolveClientIp,
} from '../../_lib/security.ts'

const ALLOWED_METHODS = ['POST'] as const
const MAX_BODY_BYTES = 8192

export async function onRequest(context: PagesFunctionContext): Promise<Response> {
  const { request, env } = context
  const method = request.method.toUpperCase()
  const corsOrigin = resolveAllowedCorsOrigin(request, env)

  const rate = await checkRateLimit(env.ZENVORA_KV, `booking-notify:${resolveClientIp(request)}`, 5, 60_000)
  if (!rate.allowed) {
    return jsonResponse(
      429,
      {
        ok: false,
        errorCode: 'RATE_LIMITED',
        retryAfterSec: rate.retryAfterSec,
        error: `Too many booking notifications. Please wait ${rate.retryAfterSec}s.`,
      },
      { corsOrigin, allowCredentials: false, vary: 'Origin', extraHeaders: { 'Retry-After': String(rate.retryAfterSec) } }
    )
  }

  if (method === 'OPTIONS') {
    return optionsResponse(request, env, ALLOWED_METHODS, 'Authorization, Content-Type', false)
  }
  if (method !== 'POST') {
    return methodNotAllowedResponse(request, env, ALLOWED_METHODS, false)
  }
  if (!isAllowedRequestOrigin(request, env, { requireOriginHeader: true })) {
    return jsonResponse(
      403,
      { ok: false, errorCode: 'FORBIDDEN_ORIGIN', error: 'Cross-origin or missing-origin request blocked.' },
      { corsOrigin, allowCredentials: false, vary: 'Authorization, Origin' }
    )
  }

  const idToken = getBearerToken(request)
  if (!idToken) {
    return jsonResponse(
      401,
      { ok: false, errorCode: 'UNAUTHORIZED', error: 'Sign in required before submitting a booking notification.' },
      { corsOrigin, allowCredentials: false, vary: 'Authorization, Origin' }
    )
  }
  try {
    const verified = await verifyFirebaseIdToken(idToken, env)
    if (!verified) {
      return jsonResponse(
        401,
        { ok: false, errorCode: 'INVALID_TOKEN', error: 'Your sign-in session expired. Please sign in again.' },
        { corsOrigin, allowCredentials: false, vary: 'Authorization, Origin' }
      )
    }
  } catch {
    return jsonResponse(
      503,
      { ok: false, errorCode: 'AUTH_VERIFY_UNAVAILABLE', error: 'Unable to verify your sign-in session right now.' },
      { corsOrigin, allowCredentials: false, vary: 'Authorization, Origin' }
    )
  }

  let rawBody: Record<string, unknown>
  try {
    rawBody = await readJsonBody(request, MAX_BODY_BYTES)
  } catch (err) {
    const msg = err instanceof Error && err.message === 'BODY_TOO_LARGE' ? 'Payload too large.' : 'Invalid JSON payload.'
    return jsonResponse(400, { ok: false, errorCode: 'BAD_REQUEST', error: msg }, { corsOrigin, vary: 'Origin' })
  }

  const validated = validateBookingAlertPayload(rawBody)
  if (!validated.ok) {
    return jsonResponse(400, { ok: false, errorCode: 'INVALID_FORMAT', error: validated.error }, { corsOrigin, vary: 'Origin' })
  }

  const lockVerification = await verifyBookingLockInFirestore({
    bookingId: validated.data.bookingId,
    lockId: validated.data.lockId,
    projectId: getFirebaseProjectId(env),
  })
  if (!lockVerification.ok) {
    return jsonResponse(
      lockVerification.status ?? 403,
      {
        ok: false,
        errorCode: lockVerification.errorCode ?? 'FORBIDDEN',
        error: lockVerification.error ?? 'Booking could not be verified.',
      },
      { corsOrigin, vary: 'Origin' }
    )
  }

  if (!isBookingResendConfigured(env)) {
    return jsonResponse(202, { ok: true, delivered: false, reason: 'EMAIL_NOT_CONFIGURED' }, { corsOrigin, vary: 'Origin' })
  }

  const dedupKey = validated.data.bookingId ? `id:${validated.data.bookingId}` : `ref:${validated.data.reference}`
  const claimed = await tryClaimBookingReference(env.ZENVORA_KV, dedupKey)
  if (!claimed) {
    return jsonResponse(200, { ok: true, delivered: false, duplicate: true }, { corsOrigin, vary: 'Origin' })
  }

  try {
    await sendBookingAlertEmail(env, validated.data)
    return jsonResponse(200, { ok: true, delivered: true }, { corsOrigin, vary: 'Origin' })
  } catch (err) {
    await releaseBookingReference(env.ZENVORA_KV, dedupKey)
    console.error('[booking-alert] Failed to send booking alert email:', err instanceof Error ? err.message : 'Unknown error')
    return jsonResponse(
      502,
      { ok: false, errorCode: 'EMAIL_SEND_FAILED', error: 'Unable to send booking alert email.' },
      { corsOrigin, vary: 'Origin' }
    )
  }
}

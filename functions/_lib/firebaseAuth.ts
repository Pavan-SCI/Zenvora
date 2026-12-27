import type { CloudflareEnv } from './env.ts'
import { getFirebaseProjectId, isAdminEmailAddress } from './env.ts'
import { base64UrlDecodeBytes, base64UrlDecodeString, getBearerToken, jsonResponse, resolveAllowedCorsOrigin } from './security.ts'

const GOOGLE_JWK_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'

interface JwkKey extends JsonWebKey {
  kid?: string
  alg?: string
}

interface JwkCache {
  keys: Record<string, JwkKey>
  expiresAt: number
}

let jwkCache: JwkCache | null = null

export interface VerifiedFirebaseToken {
  uid: string
  email: string
  emailVerified: boolean
  displayName?: string
}

function parseMaxAgeMs(cacheControl: string | null): number {
  if (!cacheControl) return 60 * 60 * 1000
  const match = cacheControl.match(/max-age=(\d+)/i)
  if (!match) return 60 * 60 * 1000
  const seconds = Number(match[1])
  if (!Number.isFinite(seconds) || seconds <= 0) return 5 * 60 * 1000
  return Math.min(seconds, 6 * 60 * 60) * 1000
}

async function getGoogleJwks(forceRefresh = false): Promise<Record<string, JwkKey>> {
  const now = Date.now()
  if (!forceRefresh && jwkCache && now < jwkCache.expiresAt) {
    return jwkCache.keys
  }
  const response = await fetch(GOOGLE_JWK_URL, {
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) {
    throw new Error('Unable to fetch Firebase public verification keys.')
  }
  const data = (await response.json()) as { keys?: JwkKey[] }
  const map: Record<string, JwkKey> = {}
  for (const jwk of data.keys ?? []) {
    if (jwk.kid) {
      map[jwk.kid] = jwk
    }
  }
  jwkCache = {
    keys: map,
    expiresAt: now + parseMaxAgeMs(response.headers.get('cache-control')),
  }
  return map
}

function decodeJwtJson<T>(segment: string): T | null {
  try {
    return JSON.parse(base64UrlDecodeString(segment)) as T
  } catch {
    return null
  }
}

interface JwtHeader {
  alg?: string
  kid?: string
}

interface JwtPayload {
  aud?: string
  iss?: string
  sub?: string
  user_id?: string
  exp?: number
  iat?: number
  nbf?: number
  auth_time?: number
  email?: string
  email_verified?: boolean
  name?: string
  firebase?: {
    tenant?: string
  }
}

export async function verifyFirebaseIdToken(
  idToken: string,
  env: CloudflareEnv
): Promise<VerifiedFirebaseToken | null> {
  if (!idToken || typeof idToken !== 'string') return null
  const parts = idToken.split('.')
  if (parts.length !== 3) return null
  const [headerB64, payloadB64, signatureB64] = parts

  const header = decodeJwtJson<JwtHeader>(headerB64)
  const payload = decodeJwtJson<JwtPayload>(payloadB64)
  if (!header || !payload) return null
  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) return null

  const nowSec = Math.floor(Date.now() / 1000)
  const expectedProjectId = getFirebaseProjectId(env)
  const expectedIssuer = `https://securetoken.google.com/${expectedProjectId}`
  if (payload.aud !== expectedProjectId) return null
  if (payload.iss !== expectedIssuer) return null
  if (typeof payload.sub !== 'string' || !payload.sub || payload.sub.length > 128) return null
  if (typeof payload.user_id === 'string' && payload.user_id !== payload.sub) return null
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) return null
  if (typeof payload.nbf === 'number' && payload.nbf > nowSec + 300) return null
  if (typeof payload.auth_time === 'number' && payload.auth_time > nowSec + 300) return null
  if (typeof payload.email !== 'string' || !payload.email) return null

  const expectedTenant = env.FIREBASE_TENANT_ID?.trim() || null
  const tokenTenant =
    payload.firebase && typeof payload.firebase.tenant === 'string' && payload.firebase.tenant.trim()
      ? payload.firebase.tenant.trim()
      : null
  if (tokenTenant !== expectedTenant) return null

  let keys = await getGoogleJwks(false)
  let jwk = keys[header.kid]
  if (!jwk) {
    keys = await getGoogleJwks(true)
    jwk = keys[header.kid]
  }
  if (!jwk) return null

  const cryptoKey = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  )

  const signingInput = new TextEncoder().encode(`${headerB64}.${payloadB64}`)
  const signatureBytes = base64UrlDecodeBytes(signatureB64)
  const valid = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    signatureBytes,
    signingInput
  )
  if (!valid) return null

  return {
    uid: payload.sub,
    email: payload.email.trim().toLowerCase(),
    emailVerified: payload.email_verified === true,
    displayName: typeof payload.name === 'string' ? payload.name : undefined,
  }
}

export async function requireVerifiedAdminUser(
  request: Request,
  env: CloudflareEnv
): Promise<{ ok: true; user: VerifiedFirebaseToken } | { ok: false; response: Response }> {
  const corsOrigin = resolveAllowedCorsOrigin(request, env)
  const idToken = getBearerToken(request)
  if (!idToken) {
    return {
      ok: false,
      response: jsonResponse(
        401,
        { ok: false, errorCode: 'UNAUTHORIZED', error: 'Sign in required before verifying your admin code.' },
        { corsOrigin, allowCredentials: true }
      ),
    }
  }
  let verified: VerifiedFirebaseToken | null
  try {
    verified = await verifyFirebaseIdToken(idToken, env)
  } catch {
    return {
      ok: false,
      response: jsonResponse(
        503,
        { ok: false, errorCode: 'AUTH_VERIFY_UNAVAILABLE', error: 'Unable to verify your sign-in token right now. Please try again.' },
        { corsOrigin, allowCredentials: true }
      ),
    }
  }
  if (!verified) {
    return {
      ok: false,
      response: jsonResponse(
        401,
        { ok: false, errorCode: 'INVALID_TOKEN', error: 'Your sign-in session expired. Please sign in again.' },
        { corsOrigin, allowCredentials: true }
      ),
    }
  }
  if (!verified.emailVerified || !isAdminEmailAddress(verified.email, env)) {
    return {
      ok: false,
      response: jsonResponse(
        403,
        { ok: false, errorCode: 'FORBIDDEN', error: 'Two-step admin verification is only available for the authorized admin account.' },
        { corsOrigin, allowCredentials: true }
      ),
    }
  }
  return { ok: true, user: verified }
}

import crypto from 'node:crypto'

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'

export function getFirebaseProjectId(): string {
  return (
    process.env.FIREBASE_PROJECT_ID?.trim() ||
    process.env.VITE_FIREBASE_PROJECT_ID?.trim() ||
    'zenvora-8ba53'
  )
}

interface CertCache {
  certs: Record<string, string>
  expiresAt: number
}

let certCache: CertCache | null = null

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

async function getGoogleCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now()
  if (!forceRefresh && certCache && now < certCache.expiresAt) {
    return certCache.certs
  }
  const response = await fetch(GOOGLE_CERTS_URL, {
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) {
    throw new Error('Unable to fetch Firebase public verification certificates.')
  }
  const certs = (await response.json()) as Record<string, string>
  certCache = {
    certs,
    expiresAt: now + parseMaxAgeMs(response.headers.get('cache-control')),
  }
  return certs
}

function decodeJwtPart<T>(segment: string): T | null {
  try {
    return JSON.parse(Buffer.from(segment, 'base64url').toString('utf8')) as T
  } catch {
    return null
  }
}

interface JwtHeader {
  alg?: string
  kid?: string
  typ?: string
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
    sign_in_provider?: string
  }
}

/**
 * Cryptographically verifies a Firebase Auth ID token using Google's public x509 certs.
 * Requires no IAM credentials or firebase-admin SDK.
 */
export async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseToken | null> {
  if (!idToken || typeof idToken !== 'string') return null
  const parts = idToken.split('.')
  if (parts.length !== 3) return null
  const [headerB64, payloadB64, signatureB64] = parts

  const header = decodeJwtPart<JwtHeader>(headerB64)
  const payload = decodeJwtPart<JwtPayload>(payloadB64)
  if (!header || !payload) return null
  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) return null

  const nowSec = Math.floor(Date.now() / 1000)
  const expectedProjectId = getFirebaseProjectId()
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

  // Enforce tenant boundary: reject any token from a foreign Firebase Identity Platform tenant.
  const expectedTenant = process.env.FIREBASE_TENANT_ID?.trim() || null
  const tokenTenant =
    payload.firebase && typeof payload.firebase.tenant === 'string' && payload.firebase.tenant.trim()
      ? payload.firebase.tenant.trim()
      : null
  if (tokenTenant !== expectedTenant) return null

  let certs = await getGoogleCerts(false)
  let certPem = certs[header.kid]
  if (!certPem) {
    certs = await getGoogleCerts(true)
    certPem = certs[header.kid]
  }
  if (!certPem) return null

  const verifier = crypto.createVerify('RSA-SHA256')
  verifier.update(`${headerB64}.${payloadB64}`)
  verifier.end()

  const valid = verifier.verify(certPem, Buffer.from(signatureB64, 'base64url'))
  if (!valid) return null

  return {
    uid: payload.sub,
    email: payload.email.trim().toLowerCase(),
    emailVerified: payload.email_verified === true,
    displayName: typeof payload.name === 'string' ? payload.name : undefined,
  }
}

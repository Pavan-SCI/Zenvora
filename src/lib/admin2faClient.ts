export interface SendAdmin2faResult {
  ok: boolean
  maskedEmail?: string
  expiresAt?: number
  resendAfterSec?: number
  retryAfterSec?: number
  errorCode?: string
  error?: string
}

export interface VerifyAdmin2faResult {
  ok: boolean
  verified?: boolean
  sessionToken?: string
  expiresAt?: number
  attemptsRemaining?: number
  errorCode?: string
  error?: string
}

export interface Admin2faConfigResult {
  ok: boolean
  emailConfigured: boolean
  provider: 'resend' | 'smtp' | null
}

async function parseJson<T>(response: Response): Promise<T> {
  const data = (await response.json().catch(() => ({}))) as T
  return data
}

export async function fetchAdmin2faConfig(): Promise<Admin2faConfigResult> {
  try {
    const response = await fetch('/api/admin-2fa/config', { method: 'GET', cache: 'no-store' })
    const data = await parseJson<Admin2faConfigResult>(response)
    return {
      ok: Boolean(data.ok),
      emailConfigured: Boolean(data.emailConfigured),
      provider: data.provider ?? null,
    }
  } catch {
    return { ok: false, emailConfigured: false, provider: null }
  }
}

export async function sendAdmin2faCodeRequest(idToken: string): Promise<SendAdmin2faResult> {
  const response = await fetch('/api/admin-2fa/send', {
    method: 'POST',
    cache: 'no-store',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
  })
  return parseJson<SendAdmin2faResult>(response)
}

export async function verifyAdmin2faCodeRequest(idToken: string, code: string): Promise<VerifyAdmin2faResult> {
  const response = await fetch('/api/admin-2fa/verify', {
    method: 'POST',
    cache: 'no-store',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ code }),
  })
  return parseJson<VerifyAdmin2faResult>(response)
}

export async function logoutAdmin2faRequest(sessionToken: string | null): Promise<void> {
  if (!sessionToken) return
  try {
    await fetch('/api/admin-2fa/logout', {
      method: 'POST',
      cache: 'no-store',
      headers: {
        'X-Admin-2FA-Token': sessionToken,
      },
    })
  } catch {
    // Ignore logout network errors; local memory token is already cleared.
  }
}

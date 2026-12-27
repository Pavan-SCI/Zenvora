export interface KVNamespaceLike {
  get(key: string): Promise<string | null>
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>
  delete(key: string): Promise<void>
}

export interface CloudflareEnv {
  ZENVORA_KV?: KVNamespaceLike
  ADMIN_2FA_SECRET?: string
  ADMIN_EMAIL?: string
  VITE_ADMIN_EMAIL?: string
  FIREBASE_PROJECT_ID?: string
  VITE_FIREBASE_PROJECT_ID?: string
  FIREBASE_TENANT_ID?: string
  RESEND_API_KEY?: string
  EMAIL_FROM?: string
  BOOKING_RESEND_API_KEY?: string
  BOOKING_EMAIL_FROM?: string
  BOOKING_ALERT_EMAIL?: string
  ALLOWED_ORIGINS?: string
  APP_URL?: string
  VITE_SITE_URL?: string
}

export interface PagesFunctionContext {
  request: Request
  env: CloudflareEnv
  params: Record<string, string | string[]>
  waitUntil(promise: Promise<unknown>): void
}

export const DEFAULT_ADMIN_EMAIL = 'pavanwish2002@gmail.com'
export const DEFAULT_FIREBASE_PROJECT_ID = 'zenvora-8ba53'
export const DEFAULT_BOOKING_ALERT_EMAIL = 'zenvoratourskalutara@gmail.com'

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase()
}

export function getConfiguredAdminEmail(env: CloudflareEnv): string {
  return (env.ADMIN_EMAIL?.trim() || env.VITE_ADMIN_EMAIL?.trim() || DEFAULT_ADMIN_EMAIL)
}

export function isAdminEmailAddress(email: string | null | undefined, env: CloudflareEnv): boolean {
  if (!email) return false
  return normalizeEmail(email) === normalizeEmail(getConfiguredAdminEmail(env))
}

export function getFirebaseProjectId(env: CloudflareEnv): string {
  return (
    env.FIREBASE_PROJECT_ID?.trim() ||
    env.VITE_FIREBASE_PROJECT_ID?.trim() ||
    DEFAULT_FIREBASE_PROJECT_ID
  )
}

export function getBookingAlertRecipient(env: CloudflareEnv): string {
  return env.BOOKING_ALERT_EMAIL?.trim() || DEFAULT_BOOKING_ALERT_EMAIL
}

export function getConfiguredOrigins(env: CloudflareEnv): string[] {
  return [
    ...(env.ALLOWED_ORIGINS?.split(',') ?? []),
    env.APP_URL ?? '',
    env.VITE_SITE_URL ?? '',
  ].filter(origin => Boolean(origin.trim()) && !origin.includes('*'))
}

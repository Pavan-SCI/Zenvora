import test from 'node:test'
import assert from 'node:assert/strict'
import {
  ADMIN_EMAIL,
  getConfiguredAdminEmail,
  isAdminEmailAddress,
  isAllowedRequestOrigin,
  resolveAllowedCorsOrigin,
  resolveClientIp,
} from '../server/admin2faCore.ts'
import {
  BOOKING_LOCK_MAX_AGE_MS,
  validateBookingAlertPayload,
  verifyBookingLockInFirestore,
} from '../server/bookingAlertCore.ts'
import { getFirebaseProjectId } from '../server/firebaseTokenVerifier.ts'
import { isValidImageSrc } from '../src/lib/validation.ts'

test('resolveClientIp ignores spoofed X-Forwarded-For when not behind a trusted proxy', () => {
  const ip = resolveClientIp(
    { 'x-forwarded-for': '198.51.100.42, 203.0.113.9' },
    '127.0.0.1',
    false
  )
  assert.equal(ip, '127.0.0.1')
})

test('resolveClientIp takes rightmost proxy-appended hop when running behind a trusted proxy', () => {
  const ip = resolveClientIp(
    {
      'x-forwarded-for': '198.51.100.42, 203.0.113.77',
      'x-cloud-trace-context': 'abc123/1;o=1',
    },
    '10.0.0.2',
    true
  )
  assert.equal(ip, '203.0.113.77')
})

test('isAllowedRequestOrigin blocks missing Origin/Referer when requireOriginHeader is true', () => {
  const headers = { host: 'localhost:3000' }
  assert.equal(isAllowedRequestOrigin(headers, [], { requireOriginHeader: false }), true)
  assert.equal(isAllowedRequestOrigin(headers, [], { requireOriginHeader: true }), false)

  assert.equal(
    isAllowedRequestOrigin({ host: 'localhost:3000', origin: 'http://localhost:3000' }, [], { requireOriginHeader: true }),
    true
  )
  assert.equal(
    isAllowedRequestOrigin({ host: 'localhost:3000', origin: 'https://evil.example' }, [], { requireOriginHeader: true }),
    false
  )
})

test('getConfiguredAdminEmail and getFirebaseProjectId honor environment overrides without breaking defaults', () => {
  const prevAdmin = process.env.ADMIN_EMAIL
  const prevViteAdmin = process.env.VITE_ADMIN_EMAIL
  const prevProject = process.env.FIREBASE_PROJECT_ID
  const prevViteProject = process.env.VITE_FIREBASE_PROJECT_ID

  try {
    delete process.env.ADMIN_EMAIL
    delete process.env.VITE_ADMIN_EMAIL
    assert.equal(getConfiguredAdminEmail(), ADMIN_EMAIL)
    assert.equal(isAdminEmailAddress(ADMIN_EMAIL), true)

    process.env.ADMIN_EMAIL = 'security-admin@zenvora.test'
    assert.equal(getConfiguredAdminEmail(), 'security-admin@zenvora.test')
    assert.equal(isAdminEmailAddress('Security-Admin@Zenvora.Test'), true)
    assert.equal(isAdminEmailAddress(ADMIN_EMAIL), false)

    delete process.env.FIREBASE_PROJECT_ID
    delete process.env.VITE_FIREBASE_PROJECT_ID
    assert.equal(getFirebaseProjectId(), 'zenvora-8ba53')

    process.env.FIREBASE_PROJECT_ID = 'custom-zenvora-proj'
    assert.equal(getFirebaseProjectId(), 'custom-zenvora-proj')
  } finally {
    if (prevAdmin === undefined) delete process.env.ADMIN_EMAIL
    else process.env.ADMIN_EMAIL = prevAdmin
    if (prevViteAdmin === undefined) delete process.env.VITE_ADMIN_EMAIL
    else process.env.VITE_ADMIN_EMAIL = prevViteAdmin
    if (prevProject === undefined) delete process.env.FIREBASE_PROJECT_ID
    else process.env.FIREBASE_PROJECT_ID = prevProject
    if (prevViteProject === undefined) delete process.env.VITE_FIREBASE_PROJECT_ID
    else process.env.VITE_FIREBASE_PROJECT_ID = prevViteProject
  }
})

test('validateBookingAlertPayload validates optional bookingId and lockId strictly', () => {
  const base = {
    reference: 'ZN-AB12CD',
    tourName: 'Kandy Cultural Day Tour',
    optionLabel: 'Kalutara pickup',
    unitPrice: 45,
    date: '2026-12-30',
    guests: 2,
    guestName: 'Kavinda Silva',
    guestEmail: 'kavinda@example.com',
    guestPhone: '+94 71 234 5678',
    notes: '',
  }

  const valid = validateBookingAlertPayload({
    ...base,
    bookingId: 'doc_12345',
    lockId: 'a1b2c3d4e5f6',
  })
  assert.equal(valid.ok, true)

  const invalidBookingId = validateBookingAlertPayload({
    ...base,
    bookingId: '../secret',
    lockId: 'a1b2c3',
  })
  assert.equal(invalidBookingId.ok, false)

  const invalidLockId = validateBookingAlertPayload({
    ...base,
    bookingId: 'doc_12345',
    lockId: 'lock with spaces',
  })
  assert.equal(invalidLockId.ok, false)
})

test('verifyBookingLockInFirestore validates live lock documents and allows graceful fallback if rules are not deployed', async () => {
  const okResult = await verifyBookingLockInFirestore({
    bookingId: 'bk_100',
    lockId: 'lock_abc',
    projectId: 'zenvora-8ba53',
    fetchImpl: (async () =>
      new Response(JSON.stringify({ fields: { bookingId: { stringValue: 'bk_100' } } }), { status: 200 })) as typeof fetch,
  })
  assert.equal(okResult.ok, true)
  assert.equal(okResult.mode, 'verified')

  const missingLockResult = await verifyBookingLockInFirestore({
    bookingId: 'bk_100',
    lockId: 'fake_lock',
    projectId: 'zenvora-8ba53',
    fetchImpl: (async () => new Response('{}', { status: 404 })) as typeof fetch,
  })
  assert.equal(missingLockResult.ok, false)
  assert.equal(missingLockResult.status, 403)
  assert.equal(missingLockResult.errorCode, 'BOOKING_NOT_FOUND')

  const mismatchResult = await verifyBookingLockInFirestore({
    bookingId: 'bk_999',
    lockId: 'lock_abc',
    projectId: 'zenvora-8ba53',
    fetchImpl: (async () =>
      new Response(JSON.stringify({ fields: { bookingId: { stringValue: 'bk_100' } } }), { status: 200 })) as typeof fetch,
  })
  assert.equal(mismatchResult.ok, false)
  assert.equal(mismatchResult.status, 403)
  assert.equal(mismatchResult.errorCode, 'BOOKING_MISMATCH')

  const unverifiedWithoutLockWhenRulesLive = await verifyBookingLockInFirestore({
    projectId: 'zenvora-8ba53',
    fetchImpl: (async () => new Response('{}', { status: 404 })) as typeof fetch,
  })
  assert.equal(unverifiedWithoutLockWhenRulesLive.ok, false)
  assert.equal(unverifiedWithoutLockWhenRulesLive.errorCode, 'BOOKING_VERIFICATION_REQUIRED')

  const fallbackWhenRulesUnavailable = await verifyBookingLockInFirestore({
    projectId: 'zenvora-8ba53',
    fetchImpl: (async () => new Response('{}', { status: 403 })) as typeof fetch,
  })
  assert.equal(fallbackWhenRulesUnavailable.ok, true)
  assert.equal(fallbackWhenRulesUnavailable.mode, 'rules_unavailable')
})

test('resolveAllowedCorsOrigin and isAllowedRequestOrigin reject spoofed X-Forwarded-Host unless trustProxy is enabled', () => {
  const spoofedHeaders = {
    host: 'zenvoratours.pages.dev',
    'x-forwarded-host': 'evil.com',
    origin: 'https://evil.com',
  }

  assert.equal(resolveAllowedCorsOrigin(spoofedHeaders, [], false), null)
  assert.equal(isAllowedRequestOrigin(spoofedHeaders, [], { requireOriginHeader: true, trustProxy: false }), false)

  // Trusted reverse proxy explicitly enabled honors forwarded host and matches legit same-host origin
  assert.equal(
    resolveAllowedCorsOrigin(
      { host: 'internal:3000', 'x-forwarded-host': 'zenvoratours.pages.dev', origin: 'https://zenvoratours.pages.dev' },
      [],
      true
    ),
    'https://zenvoratours.pages.dev'
  )
})

test('verifyBookingLockInFirestore rejects stale booking locks past the notification freshness window', async () => {
  const now = Date.UTC(2026, 11, 27, 12, 0, 0)
  const freshCreateTime = new Date(now - 5_000).toISOString()
  const staleCreateTime = new Date(now - BOOKING_LOCK_MAX_AGE_MS - 60_000).toISOString()

  const freshResult = await verifyBookingLockInFirestore({
    bookingId: 'bk_fresh',
    lockId: 'lock_fresh',
    projectId: 'zenvora-8ba53',
    now,
    fetchImpl: (async () =>
      new Response(
        JSON.stringify({
          createTime: freshCreateTime,
          fields: { bookingId: { stringValue: 'bk_fresh' } },
        }),
        { status: 200 }
      )) as typeof fetch,
  })
  assert.equal(freshResult.ok, true)
  assert.equal(freshResult.mode, 'verified')

  const staleResult = await verifyBookingLockInFirestore({
    bookingId: 'bk_stale',
    lockId: 'lock_stale',
    projectId: 'zenvora-8ba53',
    now,
    fetchImpl: (async () =>
      new Response(
        JSON.stringify({
          createTime: staleCreateTime,
          fields: { bookingId: { stringValue: 'bk_stale' } },
        }),
        { status: 200 }
      )) as typeof fetch,
  })
  assert.equal(staleResult.ok, false)
  assert.equal(staleResult.status, 403)
  assert.equal(staleResult.errorCode, 'BOOKING_ALERT_EXPIRED')
})

test('isValidImageSrc rejects javascript:, data:, and protocol-relative URLs while allowing HTTPS and app paths', () => {
  assert.equal(isValidImageSrc('https://res.cloudinary.com/demo/image/upload/v1/ella.webp'), true)
  assert.equal(isValidImageSrc('/images/ella-bridge.webp'), true)
  assert.equal(isValidImageSrc('javascript:alert(1)'), false)
  assert.equal(isValidImageSrc('data:text/html,<script>alert(1)</script>'), false)
  assert.equal(isValidImageSrc('//evil.com/payload.png'), false)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {
  ADMIN_EMAIL,
  Admin2faStore,
  IpRateLimiter,
  OTP_MAX_ATTEMPTS,
  OTP_RESEND_COOLDOWN_MS,
  OTP_TTL_MS,
  SESSION_TTL_MS,
  generateOtpCode,
  isAdminEmailAddress,
  isValidOtpFormat,
  maskEmail,
  verifyOtpHash,
  hashOtpCode,
} from '../server/admin2faCore.ts'

test('isAdminEmailAddress matches configured admin email case-insensitively', () => {
  assert.equal(isAdminEmailAddress(ADMIN_EMAIL), true)
  assert.equal(isAdminEmailAddress('  PAVANWISH2002@GMAIL.COM  '), true)
  assert.equal(isAdminEmailAddress('guest@example.com'), false)
  assert.equal(isAdminEmailAddress(null), false)
})

test('generateOtpCode produces valid 6-digit numeric strings', () => {
  for (let i = 0; i < 20; i++) {
    const code = generateOtpCode()
    assert.equal(isValidOtpFormat(code), true)
    assert.equal(code.length, 6)
  }
  assert.equal(isValidOtpFormat('12345'), false)
  assert.equal(isValidOtpFormat('1234567'), false)
  assert.equal(isValidOtpFormat('12ab56'), false)
})

test('maskEmail hides middle characters while preserving domain', () => {
  const masked = maskEmail('pavanwish2002@gmail.com')
  assert.equal(masked.startsWith('pa'), true)
  assert.equal(masked.endsWith('2@gmail.com'), true)
  assert.equal(masked.includes('•'), true)
  assert.equal(masked.includes('vanwish200'), false)
})

test('hashOtpCode and verifyOtpHash verify in constant time', () => {
  const secret = 'test-secret-key-with-enough-length'
  const hash = hashOtpCode('uid-1', '482910', secret)
  assert.equal(verifyOtpHash('uid-1', '482910', hash, secret), true)
  assert.equal(verifyOtpHash('uid-1', '482911', hash, secret), false)
  assert.equal(verifyOtpHash('uid-2', '482910', hash, secret), false)
  assert.equal(verifyOtpHash('uid-1', 'abcdef', hash, secret), false)
})

test('Admin2faStore issues single-use OTP and rejects reuse', () => {
  const store = new Admin2faStore('unit-test-signing-secret-123456')
  const t0 = 1_700_000_000_000
  const issued = store.issueOtp('admin-uid', ADMIN_EMAIL, t0, '654321')
  assert.equal(issued.ok, true)
  assert.equal(issued.code, '654321')

  const verified = store.verifyOtp('admin-uid', ADMIN_EMAIL, '654321', t0 + 1000)
  assert.equal(verified.ok, true)
  assert.ok(verified.sessionToken)

  // Single-use: second attempt with same code fails.
  const reused = store.verifyOtp('admin-uid', ADMIN_EMAIL, '654321', t0 + 2000)
  assert.equal(reused.ok, false)
  assert.equal(reused.errorCode, 'NO_CODE')
})

test('Admin2faStore enforces cooldown and expiry', () => {
  const store = new Admin2faStore('unit-test-signing-secret-123456')
  const t0 = 1_700_000_000_000
  assert.equal(store.issueOtp('admin-uid', ADMIN_EMAIL, t0, '111111').ok, true)

  const tooSoon = store.issueOtp('admin-uid', ADMIN_EMAIL, t0 + 10_000)
  assert.equal(tooSoon.ok, false)
  assert.equal(tooSoon.errorCode, 'COOLDOWN')
  assert.ok((tooSoon.retryAfterSec ?? 0) > 0)

  const expired = store.verifyOtp('admin-uid', ADMIN_EMAIL, '111111', t0 + OTP_TTL_MS + 1)
  assert.equal(expired.ok, false)
  assert.equal(expired.errorCode, 'NO_CODE')

  // After cooldown, a new OTP can be issued.
  assert.equal(store.issueOtp('admin-uid', ADMIN_EMAIL, t0 + OTP_RESEND_COOLDOWN_MS + 1, '222222').ok, true)
})

test('Admin2faStore locks and invalidates OTP after max failed attempts', () => {
  const store = new Admin2faStore('unit-test-signing-secret-123456')
  const t0 = 1_700_000_000_000
  store.issueOtp('admin-uid', ADMIN_EMAIL, t0, '908070')

  for (let i = 1; i < OTP_MAX_ATTEMPTS; i++) {
    const res = store.verifyOtp('admin-uid', ADMIN_EMAIL, '000000', t0 + i * 100)
    assert.equal(res.ok, false)
    assert.equal(res.errorCode, 'WRONG_CODE')
    assert.equal(res.attemptsRemaining, OTP_MAX_ATTEMPTS - i)
  }

  const locked = store.verifyOtp('admin-uid', ADMIN_EMAIL, '000000', t0 + 999)
  assert.equal(locked.ok, false)
  assert.equal(locked.errorCode, 'LOCKED')
  assert.equal(locked.attemptsRemaining, 0)

  // Even the real code must now fail because OTP was invalidated.
  const afterLock = store.verifyOtp('admin-uid', ADMIN_EMAIL, '908070', t0 + 1200)
  assert.equal(afterLock.ok, false)
  assert.equal(afterLock.errorCode, 'NO_CODE')
})

test('Admin2faStore session token validates identity, expiry, tampering, and revocation', () => {
  const store = new Admin2faStore('unit-test-signing-secret-123456')
  const t0 = 1_700_000_000_000
  store.issueOtp('admin-uid', ADMIN_EMAIL, t0, '123456')
  const verified = store.verifyOtp('admin-uid', ADMIN_EMAIL, '123456', t0 + 1000)
  const token = verified.sessionToken!

  assert.ok(store.validateSession(token, 'admin-uid', ADMIN_EMAIL, t0 + 2000))
  assert.equal(store.validateSession(token, 'other-uid', ADMIN_EMAIL, t0 + 2000), null)
  assert.equal(store.validateSession(token, 'admin-uid', 'other@example.com', t0 + 2000), null)
  assert.equal(store.validateSession(`${token}x`, 'admin-uid', ADMIN_EMAIL, t0 + 2000), null)
  assert.equal(store.validateSession(token, 'admin-uid', ADMIN_EMAIL, t0 + 1000 + SESSION_TTL_MS), null)

  store.revokeSession(token, t0 + 3000)
  assert.equal(store.validateSession(token, 'admin-uid', ADMIN_EMAIL, t0 + 3001), null)
})

test('Admin2faStore rollbackOtp allows immediate retry when email sending fails', () => {
  const store = new Admin2faStore('unit-test-signing-secret-123456')
  const t0 = 1_700_000_000_000
  const first = store.issueOtp('admin-uid', ADMIN_EMAIL, t0, '123456')
  assert.equal(first.ok, true)
  store.rollbackOtp('admin-uid', t0)

  const retry = store.issueOtp('admin-uid', ADMIN_EMAIL, t0 + 500, '654321')
  assert.equal(retry.ok, true)
})

test('IpRateLimiter blocks excess requests within window and resets after window passes', () => {
  const limiter = new IpRateLimiter(3, 60_000)
  const t0 = 1_700_000_000_000
  assert.equal(limiter.check('1.2.3.4', t0).allowed, true)
  assert.equal(limiter.check('1.2.3.4', t0 + 1000).allowed, true)
  assert.equal(limiter.check('1.2.3.4', t0 + 2000).allowed, true)

  const blocked = limiter.check('1.2.3.4', t0 + 3000)
  assert.equal(blocked.allowed, false)
  assert.ok(blocked.retryAfterSec >= 1)

  // Different IP is unaffected.
  assert.equal(limiter.check('5.6.7.8', t0 + 3000).allowed, true)

  // After window expires, IP is allowed again.
  assert.equal(limiter.check('1.2.3.4', t0 + 61_000).allowed, true)
})

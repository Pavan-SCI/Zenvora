import test from 'node:test'
import assert from 'node:assert/strict'
import {
  computeBookingLockId,
  findBlockingUserBooking,
  formatDuplicateBookingMessage,
  isBookingStatusActive,
  normalizeBookingEmail,
} from '../src/lib/bookingLocks'
import type { BookingRecord } from '../src/types'

function makeBooking(overrides: Partial<BookingRecord> = {}): BookingRecord {
  return {
    id: 'b-1',
    reference: 'ZN-TEST01',
    tourId: 'kandy',
    tourName: 'The heart of Kandy',
    optionId: 'colombo',
    optionLabel: 'Colombo / Negombo',
    unitPrice: 45,
    date: '2027-01-15',
    guests: 2,
    guestName: 'Alex Perera',
    guestEmail: 'alex@example.com',
    guestPhone: '+94 71 000 0000',
    notes: '',
    status: 'pending',
    createdAtMs: 1000,
    updatedAtMs: 1000,
    ...overrides,
  }
}

test('normalizeBookingEmail trims, lowercases, and bounds email addresses', () => {
  assert.equal(normalizeBookingEmail('  Alex.Perera@Example.COM  '), 'alex.perera@example.com')
  assert.equal(normalizeBookingEmail(''), '')
})

test('isBookingStatusActive treats only pending and confirmed as active locks', () => {
  assert.equal(isBookingStatusActive('pending'), true)
  assert.equal(isBookingStatusActive('confirmed'), true)
  assert.equal(isBookingStatusActive('completed'), false)
  assert.equal(isBookingStatusActive('cancelled'), false)
})

test('computeBookingLockId is deterministic, case-insensitive, non-PII, and scoped per tour', async () => {
  const idA = await computeBookingLockId('Guest@Example.com ', 'kandy')
  const idB = await computeBookingLockId('guest@example.com', 'kandy')
  const idOtherTour = await computeBookingLockId('guest@example.com', 'ella')

  assert.ok(idA)
  assert.equal(idA, idB)
  assert.notEqual(idA, idOtherTour)
  assert.match(idA!, /^[a-zA-Z0-9_-]+$/)
  assert.equal(idA!.includes('guest'), false)
  assert.equal(idA!.includes('@'), false)
  assert.equal(await computeBookingLockId('', 'kandy'), null)
  assert.equal(await computeBookingLockId('guest@example.com', ''), null)
})

test('findBlockingUserBooking blocks pending/confirmed bookings on the same tour and unlocks completed/cancelled', () => {
  const completedBooking = makeBooking({ id: 'b-done', status: 'completed' })
  const cancelledBooking = makeBooking({ id: 'b-cancel', status: 'cancelled' })
  const otherTourActive = makeBooking({ id: 'b-ella', tourId: 'ella', status: 'confirmed' })

  // Completed / cancelled bookings on the same tour + active booking on another tour must NOT block
  assert.equal(
    findBlockingUserBooking([completedBooking, cancelledBooking, otherTourActive], 'kandy', 'ALEX@example.com'),
    null
  )

  // Confirmed booking on same tour + email MUST block
  const confirmedSameTour = makeBooking({ id: 'b-active', reference: 'ZN-LIVE99', status: 'confirmed' })
  const match = findBlockingUserBooking(
    [completedBooking, otherTourActive, confirmedSameTour],
    'kandy',
    '  Alex@Example.com '
  )
  assert.equal(match?.reference, 'ZN-LIVE99')

  // Different email on signed-in account does not falsely match a booking tied to another guestEmail
  assert.equal(
    findBlockingUserBooking([confirmedSameTour], 'kandy', 'someone.else@example.com'),
    null
  )
})

test('formatDuplicateBookingMessage includes tour, email, reference, and unlock rule', () => {
  const msg = formatDuplicateBookingMessage('Kandy Tour', 'alex@example.com', 'ZN-LIVE99')
  assert.match(msg, /ZN-LIVE99/)
  assert.match(msg, /Kandy Tour/)
  assert.match(msg, /alex@example\.com/)
  assert.match(msg, /completed or cancelled/i)
})

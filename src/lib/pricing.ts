import { LIMITS } from './validation'
import type { Tour, TourOption } from '../types'

export function clampGuestCount(value: number, min: number, max: number): number {
  const safeMin = Math.max(LIMITS.bookingGuestsMin, Math.min(LIMITS.bookingGuestsMax, Math.round(min || 1)))
  const safeMax = Math.max(safeMin, Math.min(LIMITS.bookingGuestsMax, Math.round(max || LIMITS.bookingGuestsMax)))
  const rounded = Math.round(Number.isFinite(value) ? value : safeMin)
  return Math.max(safeMin, Math.min(safeMax, rounded))
}

export function getTourGuestBounds(
  tour?: Pick<Tour, 'minGuests' | 'maxGuests' | 'options'> | null,
  option?: Pick<TourOption, 'minGuests'> | null
): { min: number; max: number } {
  const rawMin = tour?.minGuests ?? option?.minGuests ?? 1
  const min = Math.max(LIMITS.bookingGuestsMin, Math.min(LIMITS.bookingGuestsMax, Math.round(rawMin || 1)))
  const rawMax = tour?.maxGuests ?? LIMITS.bookingGuestsMax
  const max = Math.max(min, Math.min(LIMITS.bookingGuestsMax, Math.round(rawMax || LIMITS.bookingGuestsMax)))
  return { min, max }
}

export function getGuestOptions(min: number, max: number): number[] {
  const count = Math.max(1, max - min + 1)
  return Array.from({ length: count }, (_, idx) => min + idx)
}

export function formatUsdAmount(amount: number): string {
  const rounded = Math.round(amount * 100) / 100
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2)
}

export interface OptionPricingSummary {
  unitPrice: number | null
  totalPrice: number | null
  isPerPerson: boolean
  guests: number
  formattedUnit: string | null
  formattedTotal: string | null
}

export function calculateOptionPricing(
  option: Pick<TourOption, 'price' | 'priceUnit'> | undefined,
  guests: number
): OptionPricingSummary {
  const safeGuests = Math.max(LIMITS.bookingGuestsMin, Math.min(LIMITS.bookingGuestsMax, Math.round(guests || 1)))
  if (!option || option.price === null || !Number.isFinite(option.price)) {
    return {
      unitPrice: null,
      totalPrice: null,
      isPerPerson: option?.priceUnit !== 'starting rate',
      guests: safeGuests,
      formattedUnit: null,
      formattedTotal: null,
    }
  }
  const unitPrice = Math.max(0, option.price)
  const isPerPerson = option.priceUnit === 'person'
  const totalPrice = isPerPerson ? Math.round(unitPrice * safeGuests * 100) / 100 : unitPrice
  return {
    unitPrice,
    totalPrice,
    isPerPerson,
    guests: safeGuests,
    formattedUnit: formatUsdAmount(unitPrice),
    formattedTotal: formatUsdAmount(totalPrice),
  }
}

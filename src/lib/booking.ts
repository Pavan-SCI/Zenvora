import { site } from '../config/site'
import { tours } from '../data/tours'
import { calculateOptionPricing } from './pricing'
import type { BookingDetails, Tour } from '../types'

export function localToday() {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export function formatDate(value: string) {
  return value ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${value}T12:00:00`)) : 'Flexible — to discuss'
}

export function whatsappLink(message: string) {
  return `${site.whatsappUrl}?text=${encodeURIComponent(message)}`
}

export function bookingLink(details: BookingDetails, selectedTour?: Tour) {
  const tour = selectedTour ?? tours.find(item => item.id === details.tourId) ?? tours[0]
  const option = tour.options.find(item => item.id === details.optionId) ?? tour.options[0]
  const pricing = calculateOptionPricing(option, details.guests)
  const priceLine = pricing.formattedTotal !== null
    ? pricing.isPerPerson
      ? `Estimated total: $${pricing.formattedTotal} USD ($${pricing.formattedUnit}/person × ${pricing.guests})`
      : `Starting rate: $${pricing.formattedUnit} USD`
    : ''

  const message = [
    `Hello Zenvora! I’d love to enquire about ${tour.name}.`,
    details.name.trim() ? `Name: ${details.name.trim()}` : '',
    details.phone?.trim() ? `Phone / WhatsApp: ${details.phone.trim()}` : '',
    details.email?.trim() ? `Email: ${details.email.trim()}` : '',
    `Option / pickup: ${option.label}`,
    `Pickup area: ${option.pickup}`,
    `Requested date: ${formatDate(details.date)}`,
    `Guests: ${pricing.guests}`,
    priceLine,
    details.notes.trim() ? `Hotel / notes: ${details.notes.trim()}` : '',
    'Please confirm availability, the final price for our party, and booking terms. Thank you!',
  ].filter(Boolean).join('\n')
  return whatsappLink(message)
}

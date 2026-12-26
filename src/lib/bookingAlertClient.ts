export interface BookingAlertRequest {
  reference: string
  bookingId?: string
  lockId?: string
  tourName: string
  optionLabel: string
  unitPrice: number | null
  date: string
  guests: number
  guestName: string
  guestEmail: string
  guestPhone: string
  notes: string
}

export async function notifyBookingAlert(payload: BookingAlertRequest): Promise<void> {
  try {
    await fetch('/api/bookings/notify', {
      method: 'POST',
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    })
  } catch {
    // Non-blocking: booking is already safely stored in Firestore even if alert email fails.
  }
}

export interface PickupLocationGroup {
  label: string
  options: readonly string[]
}

/**
 * Researched pickup coverage ordered geographically:
 * 1) Galle Road (A2) coastal corridor — North to South from Colombo to Ahungalla
 * 2) Kandy Town & nearby hotel zones
 */
export const PICKUP_LOCATION_GROUPS: readonly PickupLocationGroup[] = [
  {
    label: 'Galle Road (A2) · Colombo to Ahungalla',
    options: [
      'Colombo (Galle Face, Kollupitiya, Bambalapitiya, Wellawatte)',
      'Dehiwala & Mount Lavinia',
      'Moratuwa & Panadura',
      'Wadduwa',
      'Kalutara',
      'Beruwala (incl. Moragalla)',
      'Aluthgama & Bentota',
      'Induruwa',
      'Kosgoda',
      'Balapitiya & Ahungalla',
    ],
  },
  {
    label: 'Kandy Town & Nearby Hotels',
    options: [
      'Kandy City Center & Kandy Lake',
      'Peradeniya',
      'Katugastota & Kandy Hills',
    ],
  },
] as const

export const PICKUP_FLEXIBLE_OPTION = 'Flexible / Not sure yet'

export const PICKUP_AREAS: readonly string[] = [
  ...PICKUP_LOCATION_GROUPS.flatMap(group => group.options),
  PICKUP_FLEXIBLE_OPTION,
]

export const ADMIN_PICKUP_SUGGESTIONS: readonly string[] = [
  'Pickup from Colombo (Galle Road hotels)',
  'Pickup from Dehiwala & Mount Lavinia',
  'Pickup from Moratuwa & Panadura',
  'Pickup from Wadduwa',
  'Pickup from Kalutara',
  'Pickup from Beruwala (Moragalla)',
  'Pickup from Aluthgama & Bentota',
  'Pickup from Induruwa',
  'Pickup from Kosgoda',
  'Pickup from Balapitiya & Ahungalla',
  'Any hotel from Colombo to Ahungalla (Galle Road)',
  'Kandy City Center & Kandy Lake hotels',
  'Kandy nearby hotels (Peradeniya, Katugastota & hills)',
]

export const PICKUP_COVERAGE_SHORT =
  'Any hotel along Galle Road (Colombo–Ahungalla) or near Kandy town.'

export const PICKUP_COVERAGE_LONG =
  'We offer door-to-door pickup from any hotel along the Galle Road (A2) corridor between Colombo and Ahungalla — including Colombo, Dehiwala, Mount Lavinia, Moratuwa, Panadura, Wadduwa, Kalutara, Beruwala, Aluthgama, Bentota, Induruwa, Kosgoda, Balapitiya and Ahungalla — as well as any hotel in or near Kandy town (Kandy City Center, Kandy Lake, Peradeniya, Katugastota and nearby hill hotels).'

export function mergePickupNote(pickupArea: string, existingNotes: string): string {
  const cleanArea = pickupArea.trim()
  const cleanNotes = existingNotes.trim()
  if (!cleanArea || cleanArea === PICKUP_FLEXIBLE_OPTION) return cleanNotes
  if (!cleanNotes) return `Pickup area: ${cleanArea}`
  const lowerNotes = cleanNotes.toLowerCase()
  const firstToken = cleanArea.split(/[(&,/]/)[0].trim().toLowerCase()
  if (lowerNotes.includes(cleanArea.toLowerCase()) || (firstToken.length >= 4 && lowerNotes.includes(firstToken))) {
    return cleanNotes
  }
  return `Pickup area: ${cleanArea} · ${cleanNotes}`
}

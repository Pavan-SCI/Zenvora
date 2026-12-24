export type Category = 'All experiences' | 'Culture & heritage' | 'Hills & adventure' | 'Nature & wildlife'

export interface TourOption {
  id: string
  label: string
  price: number | null
  priceUnit: 'person' | 'starting rate'
  description: string
  pickup: string
  minGuests: number
  extraInclusions?: string[]
  exclusions?: string[]
}

export interface Tour {
  id: string
  name: string
  shortName: string
  category: Exclude<Category, 'All experiences'>
  location: string
  image: string
  imageAlt: string
  gallery: { src: string; alt: string; caption: string }[]
  badge: string
  duration: string
  durationNote: string
  description: string
  introduction: string
  highlights: string[]
  itinerary: { title: string; description: string; optional?: boolean }[]
  inclusions: string[]
  exclusions: string[]
  beforeYouGo: string[]
  options: TourOption[]
  getYourGuideUrl?: string
}

export interface BookingDetails {
  tourId: string
  optionId: string
  date: string
  guests: number
  name: string
  notes: string
}

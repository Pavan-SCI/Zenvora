export type Category = 'All experiences' | 'Culture & heritage' | 'Hills & adventure' | 'Nature & wildlife'

export type TourCategory = Exclude<Category, 'All experiences'>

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

export interface TourGalleryItem {
  src: string
  alt: string
  caption: string
}

export interface TourItineraryItem {
  title: string
  description: string
  optional?: boolean
}

export interface Tour {
  id: string
  name: string
  shortName: string
  category: TourCategory
  location: string
  image: string
  imageAlt: string
  imageLabel?: string
  imagePosition?: string
  gallery: TourGalleryItem[]
  badge: string
  duration: string
  durationNote: string
  description: string
  introduction: string
  highlights: string[]
  itinerary: TourItineraryItem[]
  inclusions: string[]
  exclusions: string[]
  beforeYouGo: string[]
  options: TourOption[]
  getYourGuideUrl?: string
  minGuests?: number
  maxGuests?: number
  order?: number
  active?: boolean
}

export interface HeroSlide {
  id: string
  name: string
  location: string
  caption: string
  alt: string
  imageUrl: string
  position: string
  order: number
  active: boolean
}

export interface BookingDetails {
  tourId: string
  optionId: string
  date: string
  guests: number
  name: string
  email: string
  phone: string
  notes: string
}

export type BookingStatus = 'pending' | 'confirmed' | 'completed' | 'cancelled'

export interface BookingRecord {
  id: string
  reference: string
  userId?: string
  tourId: string
  tourName: string
  optionId: string
  optionLabel: string
  unitPrice: number | null
  date: string
  guests: number
  guestName: string
  guestEmail: string
  guestPhone: string
  notes: string
  status: BookingStatus
  adminNote?: string
  createdAtMs: number
  updatedAtMs: number
}

export type TravelStyle = 'Relaxed' | 'Balanced' | 'Adventure' | 'Culture & heritage' | 'Family'

export type ContactPreference = 'whatsapp' | 'email' | 'phone'

export interface UserProfile {
  uid: string
  email: string
  fullName: string
  phone: string
  photoUrl: string
  country: string
  preferredPickupArea: string
  defaultHotel: string
  defaultGuests: number
  travelStyle: TravelStyle
  dietaryNotes: string
  accessibilityNotes: string
  preferredContact: ContactPreference
  notifyBookingUpdates: boolean
  notifyOffers: boolean
  createdAtMs: number
  updatedAtMs: number
}


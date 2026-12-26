import { tours as baseTours } from '../data/tours'
import type { HeroSlide, Tour } from '../types'

export const CURATED_IMAGES = [
  { label: 'Ella Nine Arch Bridge (Sunrise)', url: '/images/hero-ella.jpg', position: '64% 52%' },
  { label: 'Kandy Temple of the Tooth (Twilight)', url: '/images/hero-kandy.jpg', position: '62% 48%' },
  { label: 'Bentota River Mangroves (Dawn)', url: '/images/hero-bentota.jpg', position: '58% 52%' },
  { label: 'South Coast Cove (Golden Hour)', url: '/images/hero-coast.jpg', position: '62% 54%' },
  { label: 'Ella Little Adam’s Peak Views', url: '/images/ella-hills.webp', position: '50% 50%' },
  { label: 'Peradeniya Royal Botanic Gardens', url: '/images/kandy-garden.webp', position: '50% 50%' },
  { label: 'Bentota River Boat Island', url: '/images/bentota-boat.webp', position: '50% 50%' },
  { label: 'Sri Lanka Coastline', url: '/images/sri-lanka-coast.webp', position: '50% 50%' },
] as const

export const defaultHeroSlides: HeroSlide[] = [
  {
    id: 'ella-sunrise',
    name: 'Ella',
    location: 'ELLA, SRI LANKA',
    caption: 'Nine Arch Bridge at sunrise',
    alt: 'Nine Arch Bridge curving through misty emerald tea plantations in Ella, Sri Lanka at golden sunrise',
    imageUrl: '/images/hero-ella.jpg',
    position: '66% 52%',
    order: 0,
    active: true,
  },
  {
    id: 'kandy-twilight',
    name: 'Kandy',
    location: 'KANDY, SRI LANKA',
    caption: 'Temple of the Tooth at twilight',
    alt: 'Temple of the Sacred Tooth Relic glowing warmly across glassy Kandy Lake at blue-hour twilight',
    imageUrl: '/images/hero-kandy.jpg',
    position: '64% 48%',
    order: 1,
    active: true,
  },
  {
    id: 'bentota-dawn',
    name: 'Bentota River',
    location: 'BENTOTA, SRI LANKA',
    caption: 'Mangrove sanctuary at dawn',
    alt: 'Handcrafted wooden boat gliding along mirror-like Bentota River through sunlit mangrove canopies',
    imageUrl: '/images/hero-bentota.jpg',
    position: '60% 52%',
    order: 2,
    active: true,
  },
  {
    id: 'south-coast-golden',
    name: 'Sri Lanka coast',
    location: 'THE SOUTH COAST',
    caption: 'Golden hour along the cove',
    alt: 'Leaning coconut palms overlooking turquoise waves and golden sands on Sri Lanka’s unspoiled south coast',
    imageUrl: '/images/hero-coast.jpg',
    position: '62% 54%',
    order: 3,
    active: true,
  },
]

const upgradedTourMedia: Record<string, { image: string; imageLabel: string; imagePosition: string; imageAlt: string }> = {
  kandy: {
    image: '/images/hero-kandy.jpg',
    imageLabel: 'Kandy & Peradeniya',
    imagePosition: '62% 48%',
    imageAlt: 'Temple of the Sacred Tooth Relic glowing softly over Kandy Lake at twilight',
  },
  ella: {
    image: '/images/hero-ella.jpg',
    imageLabel: 'Ella & Hill Country',
    imagePosition: '64% 52%',
    imageAlt: 'Nine Arch Bridge curving through misty emerald tea hills in Ella at sunrise',
  },
  bentota: {
    image: '/images/hero-bentota.jpg',
    imageLabel: 'Bentota River',
    imagePosition: '58% 52%',
    imageAlt: 'Wooden riverboat gliding through sunlit emerald mangroves on Bentota River',
  },
}

export const defaultTours: Tour[] = baseTours.map((tour, index) => {
  const media = upgradedTourMedia[tour.id]
  return {
    ...tour,
    image: media?.image ?? tour.image,
    imageAlt: media?.imageAlt ?? tour.imageAlt,
    imageLabel: media?.imageLabel ?? tour.location,
    imagePosition: media?.imagePosition ?? '50% 50%',
    gallery: tour.gallery.map((item, gIdx) =>
      gIdx === 0 && media ? { ...item, src: media.image, alt: media.imageAlt } : item
    ),
    order: index,
    active: true,
  }
})

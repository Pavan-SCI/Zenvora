import { site } from '../config/site'
import { tours } from '../data/tours'
import type { Tour } from '../types'

export const homeMetadata = {
  title: 'Zenvora — Private Day Tours & River Safaris in Sri Lanka',
  description: 'See Sri Lanka a little differently. Discover personal, privately hosted Kandy day tours, Ella adventures and Bentota river safaris. Plan your journey directly with Zenvora.',
  image: '/images/social-cover.jpg',
  imageAlt: 'The green hills and Nine Arch Bridge of Ella, Sri Lanka',
  path: '/',
  found: true,
}

export function tourMetadata(tour: Tour) {
  return {
    title: `${tour.name} | ${site.name}`,
    description: tour.description,
    image: tour.image,
    imageAlt: tour.imageAlt,
    path: `/tours/${tour.id}`,
    found: true,
  }
}

export function pageMetadata(pathname: string) {
  if (pathname === '/') return homeMetadata
  if (pathname.startsWith('/account')) {
    return {
      ...homeMetadata,
      title: `My Account & Bookings | ${site.name}`,
      description: 'Sign in to view your Sri Lanka tour bookings, check confirmation status, and manage your travel profile.',
      path: '/account',
      found: false,
    }
  }
  if (pathname.startsWith('/zenvora-desk')) {
    return {
      ...homeMetadata,
      title: `Admin Studio | ${site.name}`,
      description: 'Manage Zenvora tours, hero slides, and booking requests.',
      path: '/zenvora-desk',
      found: false,
    }
  }
  const match = /^\/tours\/([^/]+)\/?$/.exec(pathname)
  const tour = tours.find(item => item.id === match?.[1])
  return tour ? tourMetadata(tour) : {
    ...homeMetadata,
    title: `Page not found | ${site.name}`,
    description: 'Explore private Sri Lankan day tours and river safaris with Zenvora.',
    path: pathname,
    found: false,
  }
}

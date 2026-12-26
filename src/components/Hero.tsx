import { m, useScroll, useSpring, useTransform } from 'motion/react'
import { ArrowDown, ArrowRight, ArrowUpRight, CalendarDays, ChevronDown, MapPin, Sparkles, Users } from 'lucide-react'
import { useRef, useState } from 'react'
import { useSiteData } from '../contexts/SiteDataContext'
import type { BookingDetails } from '../types'
import { localToday, whatsappLink } from '../lib/booking'
import { clampGuestCount, getTourGuestBounds } from '../lib/pricing'
import { LIMITS } from '../lib/validation'
import { WhatsAppIcon } from './WhatsAppIcon'
import { useCinematicMotion } from './CinematicMotion'
import { HeroSlideshow } from './HeroSlideshow'

interface Props { booking: BookingDetails; onBookingChange: (patch: Partial<BookingDetails>) => void; onFind: (destination: string) => void }

export function Hero({ booking, onBookingChange, onFind }: Props) {
  const { tours } = useSiteData()
  const [destination, setDestination] = useState('all')
  const heroRef = useRef<HTMLElement>(null)
  const { enabled } = useCinematicMotion()
  const { scrollYProgress } = useScroll({ target: heroRef, offset: ['start start', 'end start'] })
  const cameraProgress = useSpring(scrollYProgress, { stiffness: 155, damping: 28, mass: 0.3, restDelta: 0.002 })
  const imageY = useTransform(cameraProgress, [0, 1], ['0%', '9%'])
  const imageScale = useTransform(cameraProgress, [0, 1], [1.03, 1.13])
  const contentY = useTransform(cameraProgress, [0, 1], [0, 46])
  const selectedTour = destination === 'all' ? null : (tours.find(tour => tour.id === destination) ?? null)
  const { min: minimumGuests, max: maximumGuests } = selectedTour
    ? getTourGuestBounds(selectedTour, selectedTour.options[0])
    : { min: LIMITS.bookingGuestsMin, max: LIMITS.bookingGuestsMax }
  const heroGuests = clampGuestCount(booking.guests, minimumGuests, maximumGuests)
  const enter = (delay: number) => ({ duration: 0.8, delay: enabled ? delay : 0, ease: [0.22, 1, 0.36, 1] as const })

  return (
    <section id="home" ref={heroRef} className="hero-section cinematic-hero">
      <div className="hero">
        <HeroSlideshow imageY={imageY} imageScale={imageScale} />
        <div className="hero-shade" aria-hidden="true" />
        <div className="cinema-grain" aria-hidden="true" />

        <m.div className="hero-content container" style={{ y: enabled ? contentY : 0 }}>
          <m.div
            className="eyebrow hero-eyebrow"
            initial={enabled ? { opacity: 0, y: 10 } : false}
            animate={{ opacity: 1, y: 0 }}
            transition={enter(0.05)}
          >
            <span className="hero-eyebrow-rule" aria-hidden="true" />
            <span>Private journeys · Sri Lanka</span>
          </m.div>

          <h1 aria-label="A little island. A world of wonder.">
            <span className="hero-title-mask">
              <m.span
                className="hero-title-line"
                initial={enabled ? { y: '106%' } : false}
                animate={{ y: 0 }}
                transition={enter(0.1)}
              >
                A little island.
              </m.span>
            </span>
            <span className="hero-title-mask">
              <m.span
                className="hero-title-line"
                initial={enabled ? { y: '106%' } : false}
                animate={{ y: 0 }}
                transition={enter(0.2)}
              >
                A world of <em>wonder.</em>
              </m.span>
            </span>
          </h1>

          <m.p
            className="hero-description"
            initial={enabled ? { opacity: 0, y: 12 } : false}
            animate={{ opacity: 1, y: 0 }}
            transition={enter(0.32)}
          >
            Private journeys, local hosts, and unhurried days across the Sri Lanka we call home.
          </m.p>

          <m.div
            className="hero-actions"
            initial={enabled ? { opacity: 0, y: 12 } : false}
            animate={{ opacity: 1, y: 0 }}
            transition={enter(0.4)}
          >
            <a className="button button-cream" href="#experiences">
              Find your experience <ArrowUpRight size={18} />
            </a>
            <a
              className="hero-chat"
              href={whatsappLink('Hello Zenvora! I’d love your help planning a day in Sri Lanka.')}
              target="_blank"
              rel="noopener noreferrer"
            >
              <WhatsAppIcon size={18} /> Let’s plan something special
            </a>
          </m.div>
        </m.div>

        <a className="hero-scroll-orbit" href="#experiences" aria-label="Scroll to our tour experiences">
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <defs>
              <path id="zenvora-orbit" d="M60,60 m-44,0 a44,44 0 1,1 88,0 a44,44 0 1,1 -88,0" />
            </defs>
            <text>
              <textPath href="#zenvora-orbit">SCROLL TO EXPLORE · SCROLL TO EXPLORE · </textPath>
            </text>
          </svg>
          <span><ArrowDown size={18} /></span>
        </a>
      </div>

      <m.form
        className="trip-finder"
        initial={enabled ? { opacity: 0, y: 16 } : false}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.55, delay: enabled ? 0.28 : 0, ease: [0.22, 1, 0.36, 1] }}
        onSubmit={event => { event.preventDefault(); onFind(destination) }}
      >
        <label className="finder-field destination-field">
          <MapPin size={19} />
          <span>
            <span className="field-label">Where’s calling you?</span>
            <span className="select-wrap">
              <select
                aria-label="Choose a destination"
                value={destination}
                onChange={event => {
                  const value = event.target.value
                  setDestination(value)
                  const tour = tours.find(item => item.id === value)
                  if (tour) onBookingChange({ tourId: tour.id, optionId: tour.options[0].id })
                }}
              >
                <option value="all">Somewhere wonderful</option>
                {tours.map(tour => (
                  <option key={tour.id} value={tour.id}>
                    {tour.shortName} · {tour.category.toLowerCase()}
                  </option>
                ))}
              </select>
              <ChevronDown size={14} />
            </span>
          </span>
        </label>

        <label className="finder-field">
          <CalendarDays size={19} />
          <span>
            <span className="field-label">When are you visiting?</span>
            <input
              aria-label="Preferred travel date"
              type="date"
              min={localToday()}
              value={booking.date}
              onChange={event => onBookingChange({ date: event.target.value })}
            />
          </span>
        </label>

        <label className="finder-field guests-field">
          <Users size={19} />
          <span>
            <span className="field-label">Your travel crew</span>
            <span className="select-wrap">
              <select
                aria-label="Number of guests"
                value={heroGuests}
                onChange={event => onBookingChange({ guests: Number(event.target.value) })}
              >
                {[1, 2, 3, 4, 5, 6, 7, 8].map(n => {
                  const outOfRange = n < minimumGuests || n > maximumGuests
                  return (
                    <option key={n} value={n} disabled={outOfRange}>
                      {n} {n === 1 ? 'traveller' : 'travellers'}
                      {n < minimumGuests ? ` · min. ${minimumGuests}` : n > maximumGuests ? ` · max. ${maximumGuests}` : ''}
                    </option>
                  )
                })}
              </select>
              <ChevronDown size={14} />
            </span>
          </span>
        </label>

        <button className="button button-green finder-submit" type="submit">
          Let’s explore <ArrowRight size={17} />
        </button>
      </m.form>

      <div className="hero-assurances container">
        <span><Users size={14} /> Just you & your people</span>
        <span className="assurance-sep" aria-hidden="true">·</span>
        <span><MapPin size={14} /> Hosted by locals</span>
        <span className="assurance-sep" aria-hidden="true">·</span>
        <span><Sparkles size={14} /> Made personal</span>
      </div>
    </section>
  )
}

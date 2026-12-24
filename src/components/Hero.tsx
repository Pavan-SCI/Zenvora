import { m, useScroll, useSpring, useTransform } from 'motion/react'
import { ArrowDown, ArrowRight, ArrowUpRight, CalendarDays, ChevronDown, MapPin, Sparkles, Users } from 'lucide-react'
import { useRef, useState } from 'react'
import { site } from '../config/site'
import { tours } from '../data/tours'
import type { BookingDetails } from '../types'
import { localToday, whatsappLink } from '../lib/booking'
import { WhatsAppIcon } from './WhatsAppIcon'
import { useCinematicMotion } from './CinematicMotion'
import { HeroSlideshow } from './HeroSlideshow'

interface Props { booking: BookingDetails; onBookingChange: (patch: Partial<BookingDetails>) => void; onFind: (destination: string) => void }

export function Hero({ booking, onBookingChange, onFind }: Props) {
  const [destination, setDestination] = useState('all')
  const heroRef = useRef<HTMLElement>(null)
  const { enabled } = useCinematicMotion()
  const { scrollYProgress } = useScroll({ target: heroRef, offset: ['start start', 'end start'] })
  const cameraProgress = useSpring(scrollYProgress, { stiffness: 130, damping: 28, mass: 0.4 })
  const imageY = useTransform(cameraProgress, [0, 1], ['0%', '10%'])
  const imageScale = useTransform(cameraProgress, [0, 1], [1.04, 1.16])
  const contentY = useTransform(cameraProgress, [0, 1], [0, 65])
  const postcardY = useTransform(cameraProgress, [0, 1], [0, -70])
  const activeTour = tours.find(tour => tour.id === booking.tourId) ?? tours[0]
  const minimumGuests = (activeTour.options.find(option => option.id === booking.optionId) ?? activeTour.options[0]).minGuests
  const enter = (delay: number) => ({ duration: 0.9, delay: enabled ? delay : 0, ease: [0.22, 1, 0.36, 1] as const })

  return <section id="home" ref={heroRef} className="hero-section cinematic-hero">
    <div className="hero">
      <HeroSlideshow imageY={imageY} imageScale={imageScale} />
      <div className="hero-shade" />
      <div className="hero-cinema-frame" aria-hidden="true"><i /><i /><i /><i /></div>
      <div className="cinema-grain" aria-hidden="true" />
      <m.div className="hero-content container" style={{ y: enabled ? contentY : 0 }}>
        <m.div className="eyebrow hero-eyebrow" initial={enabled ? { opacity: 0, y: 14 } : false} animate={{ opacity: 1, y: 0 }} transition={enter(0.12)}><span className="tiny-sun">✳</span> YOUR ISLAND STORY STARTS HERE</m.div>
        <h1 aria-label="A little island. A world of wonder."><span className="hero-title-mask"><m.span className="hero-title-line" initial={enabled ? { y: '110%' } : false} animate={{ y: 0 }} transition={enter(0.2)}>A little island.</m.span></span><span className="hero-title-mask"><m.span className="hero-title-line" initial={enabled ? { y: '110%' } : false} animate={{ y: 0 }} transition={enter(0.36)}>A world of <em>wonder.</em></m.span></span></h1>
        <m.p className="hero-description" initial={enabled ? { opacity: 0, y: 18 } : false} animate={{ opacity: 1, y: 0 }} transition={enter(0.62)}>Private journeys. Local hearts. Unforgettable days.<br className="desktop-break" /> Discover the Sri Lanka we call home.</m.p>
        <m.div className="hero-actions" initial={enabled ? { opacity: 0, y: 18 } : false} animate={{ opacity: 1, y: 0 }} transition={enter(0.75)}><a className="button button-cream" href="#experiences">Find your experience <ArrowUpRight size={19} /></a><a className="hero-chat" href={whatsappLink('Hello Zenvora! I’d love your help planning a day in Sri Lanka.')} target="_blank" rel="noopener noreferrer"><WhatsAppIcon size={20} /> Let’s plan something special</a></m.div>
      </m.div>
      <m.a href="#experiences" className="hero-postcard" style={{ y: enabled ? postcardY : 0 }} initial={enabled ? { opacity: 0, x: 30 } : false} animate={{ opacity: 1, x: 0 }} transition={enter(0.9)} aria-label="Explore our private tour experiences"><span className="hero-postcard-image"><img src={site.images.story} alt="" width="150" height="180" loading="lazy" /></span><span className="hero-postcard-copy"><span>YOUR DAY, YOUR WAY</span><strong>A little adventure.<br />Made just for you.</strong><span className="hero-postcard-bottom">Explore your next day <ArrowUpRight size={16} /></span></span></m.a>
      <div className="hero-bottom-line"><span><span className="status-dot" /> THOUGHTFULLY LOCAL. ALWAYS PERSONAL.</span><span className="hero-scroll-caption">YOUR NEXT ADVENTURE STARTS BELOW</span></div>
      <a className="hero-scroll-orbit" href="#experiences" aria-label="Scroll to our tour experiences"><svg viewBox="0 0 120 120" aria-hidden="true"><defs><path id="zenvora-orbit" d="M60,60 m-45,0 a45,45 0 1,1 90,0 a45,45 0 1,1 -90,0" /></defs><text><textPath href="#zenvora-orbit">SCROLL TO FEEL MORE · SCROLL TO FEEL MORE · </textPath></text></svg><span><ArrowDown size={22} /></span></a>
    </div>
    <m.form className="trip-finder" initial={enabled ? { opacity: 0, y: 25 } : false} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.5 }} onSubmit={event => { event.preventDefault(); onFind(destination) }}>
      <label className="finder-field destination-field"><MapPin size={20} /><span><span className="field-label">Where’s calling you?</span><span className="select-wrap"><select aria-label="Choose a destination" value={destination} onChange={event => { const value = event.target.value; setDestination(value); const tour = tours.find(item => item.id === value); if (tour) onBookingChange({ tourId: tour.id, optionId: tour.options[0].id }) }}><option value="all">Somewhere wonderful</option><option value="kandy">Kandy · culture & heritage</option><option value="ella">Ella · hills & adventure</option><option value="bentota">Bentota · river safari</option></select><ChevronDown size={14} /></span></span></label>
      <label className="finder-field"><CalendarDays size={20} /><span><span className="field-label">When are you visiting?</span><input aria-label="Preferred travel date" type="date" min={localToday()} value={booking.date} onChange={event => onBookingChange({ date: event.target.value })} /></span></label>
      <label className="finder-field guests-field"><Users size={20} /><span><span className="field-label">Your travel crew</span><span className="select-wrap"><select aria-label="Number of guests" value={booking.guests} onChange={event => onBookingChange({ guests: Number(event.target.value) })}>{[1, 2, 3, 4, 5, 6, 7, 8].map(n => <option key={n} value={n} disabled={n < minimumGuests}>{n} {n === 1 ? 'traveller' : 'travellers'}{n < minimumGuests ? ' · min. 2 for Kandy' : ''}</option>)}</select><ChevronDown size={14} /></span></span></label>
      <button className="button button-green finder-submit" type="submit">Let’s explore <ArrowRight size={18} /></button>
    </m.form>
    <div className="hero-assurances container"><span><Users size={15} /> Just you & your people</span><span><MapPin size={15} /> Hosted by locals</span><span><Sparkles size={15} /> Made personal</span></div>
  </section>
}

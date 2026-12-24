import { ArrowUpRight, Clock3, MapPin, Users } from 'lucide-react'
import { m } from 'motion/react'
import { Link } from 'react-router-dom'
import type { Tour } from '../types'
import { useCinematicMotion } from './CinematicMotion'

export function TourCard({ tour, index }: { tour: Tour; index: number }) {
  const option = tour.options[0]
  const { enabled } = useCinematicMotion()
  const copy = {
    hidden: { opacity: 0, y: 24 },
    visible: { opacity: 1, y: 0, transition: { duration: enabled ? 0.6 : 0, ease: [0.22, 1, 0.36, 1] as const } },
  }
  return <m.article className="tour-card" data-card-reveal={tour.id} layout initial={enabled ? 'hidden' : false} animate={!enabled ? 'visible' : undefined} whileInView="visible" exit={{ opacity: 0, y: 15 }} viewport={{ once: true, amount: 0.08 }} whileHover={enabled ? { y: -7 } : undefined} variants={{
    hidden: { opacity: 0, y: 82, rotateX: 8, rotate: index % 2 ? 1.8 : -1.8, scale: 0.95 },
    visible: { opacity: 1, y: 0, rotateX: 0, rotate: 0, scale: 1, transition: { duration: enabled ? 0.85 : 0, delay: enabled ? index * 0.12 : 0, staggerChildren: enabled ? 0.08 : 0, delayChildren: enabled ? 0.1 : 0, ease: [0.22, 1, 0.36, 1] } },
  }}>
    <Link className="tour-image-button" to={`/tours/${tour.id}`} aria-label={`View ${tour.name}`}>
      <m.div className="tour-photo-reveal" data-image-reveal="card" variants={{ hidden: { clipPath: 'inset(0% 0% 100% 0%)', scale: 1.15 }, visible: { clipPath: 'inset(0% 0% 0% 0%)', scale: 1, transition: { duration: enabled ? 1.1 : 0, ease: [0.22, 1, 0.36, 1] } } }}><img src={tour.image} alt={tour.imageAlt} width="760" height="620" loading="lazy" /></m.div>
      <span className="tour-badge">{tour.badge}</span>
      <span className="tour-image-arrow"><ArrowUpRight size={20} /></span>
      <span className="tour-image-location"><MapPin size={13} /> {tour.id === 'ella' ? 'ELLA & THE HILL COUNTRY' : tour.id === 'kandy' ? 'KANDY & PERADENIYA' : 'BENTOTA RIVER'}</span>
    </Link>
    <m.div className="tour-card-content" variants={{ hidden: {}, visible: { transition: { staggerChildren: enabled ? 0.065 : 0, delayChildren: enabled ? 0.12 : 0 } } }}>
      <m.span className="tour-category" variants={copy}>{tour.category}</m.span>
      <m.h3 variants={copy}><Link to={`/tours/${tour.id}`}>{tour.shortName}</Link></m.h3>
      <m.p variants={copy}>{tour.description}</m.p>
      <m.div className="tour-meta" variants={copy}><span><Clock3 size={14} /> {tour.duration}</span><span><Users size={14} /> Private experience</span></m.div>
      <m.div className="tour-card-footer" variants={copy}><div className="tour-price">{option.price !== null ? <><span>From </span><strong>${option.price}</strong><span className="price-unit"> USD {option.priceUnit === 'person' ? '/ person' : '· starting rate'}</span></> : <><strong className="quote-price">Let’s make a plan</strong><span className="price-unit">Ask for your personal quote</span></>}</div><Link className="tour-details-button" to={`/tours/${tour.id}`} aria-label={`View details for ${tour.shortName}`}><span>View tour</span><ArrowUpRight size={17} /></Link></m.div>
      <m.span className="pickup-note" variants={copy}><MapPin size={12} /> {tour.location}{tour.id === 'kandy' ? ' hotel pickup · min. 2 guests' : ''}</m.span>
    </m.div>
  </m.article>
}

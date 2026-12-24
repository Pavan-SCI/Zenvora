import { useEffect, useRef } from 'react'
import { ArrowLeft, ArrowRight, ChevronRight, Clock3, MapPin, Users } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { m } from 'motion/react'
import { tours } from '../data/tours'
import { TourContent } from '../components/TourContent'
import { TourBookingPanel } from '../components/TourBookingPanel'
import { TourCard } from '../components/TourCard'
import { TourGallery } from '../components/TourGallery'
import { NotFoundPage } from './NotFoundPage'
import type { BookingDetails, Tour } from '../types'

interface Props { booking: BookingDetails; onBookingChange: (patch: Partial<BookingDetails>) => void }

export default function TourPage(props: Props) {
  const { tourId } = useParams()
  const tour = tours.find(item => item.id === tourId)
  return tour ? <TourDetails key={tour.id} tour={tour} {...props} /> : <NotFoundPage />
}

function TourDetails({ tour, booking, onBookingChange }: Props & { tour: Tour }) {
  const headingRef = useRef<HTMLHeadingElement>(null)
  const option = tour.options.find(item => item.id === booking.optionId) ?? tour.options[0]
  const tourBooking = { ...booking, tourId: tour.id, optionId: option.id, guests: Math.max(booking.guests, option.minGuests) }

  useEffect(() => {
    onBookingChange({ tourId: tour.id })
    headingRef.current?.focus({ preventScroll: true })
  }, [tour.id, onBookingChange])

  return <main id="main-content" className="tour-page">
    <div className="container">
      <div className="tour-page-topline">
        <Link className="tour-back-link" to="/#experiences"><ArrowLeft size={17} /> All experiences</Link>
        <nav className="tour-breadcrumbs" aria-label="Breadcrumb"><Link to="/">Home</Link><ChevronRight size={13} /><Link to="/#experiences">Experiences</Link><ChevronRight size={13} /><span aria-current="page">{tour.shortName}</span></nav>
      </div>
      <m.header className="tour-page-heading" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45 }}>
        <h1 ref={headingRef} tabIndex={-1}>{tour.name}</h1>
      </m.header>
      <TourGallery tour={tour} />
      <div className="tour-page-intro">
        <span className="eyebrow tour-page-category"><span className="eyebrow-line" /> {tour.category}</span>
        <p>{tour.description}</p>
        <div className="detail-facts"><span><Clock3 size={17} />{tour.duration}</span><span><Users size={17} />Your private party</span><span><MapPin size={17} />{option.pickup}</span></div>
      </div>
      <nav className="detail-anchor-nav" aria-label="Tour sections"><a href="#tour-overview">Overview</a><a href="#tour-itinerary">Itinerary</a><a href="#tour-inclusions">What’s included</a><a href="#tour-before">Good to know</a><a href="#tour-booking" className="tour-booking-shortcut">Plan your day <ArrowRight size={15} /></a></nav>
      <div className="detail-layout">
        <TourContent tour={tour} option={option} />
        <TourBookingPanel tour={tour} option={option} booking={tourBooking} onBookingChange={onBookingChange} />
      </div>
      <section className="related-tours" aria-labelledby="related-tours-heading"><div className="section-heading"><div><span className="eyebrow"><span className="eyebrow-line" /> A LITTLE MORE ISLAND INSPIRATION</span><h2 id="related-tours-heading">Another day. Another adventure.</h2></div><Link to="/#experiences" className="text-link">All experiences <ArrowRight size={17} /></Link></div><div className="tours-grid">{tours.filter(item => item.id !== tour.id).map((item, index) => <TourCard key={item.id} tour={item} index={index} />)}</div></section>
    </div>
  </main>
}

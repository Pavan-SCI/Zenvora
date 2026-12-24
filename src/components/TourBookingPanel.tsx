import { ArrowUpRight, Check } from 'lucide-react'
import { site } from '../config/site'
import { bookingLink, localToday, whatsappLink } from '../lib/booking'
import type { BookingDetails, Tour, TourOption } from '../types'
import { WhatsAppIcon } from './WhatsAppIcon'

interface Props {
  tour: Tour
  option: TourOption
  booking: BookingDetails
  onBookingChange: (patch: Partial<BookingDetails>) => void
}

export function TourBookingPanel({ tour, option, booking, onBookingChange }: Props) {
  const gygUrl = tour.getYourGuideUrl ?? site.getYourGuideUrl
  return <aside id="tour-booking" className="detail-booking" aria-label="Plan and book this tour"><div className="detail-booking-card"><span className="eyebrow">MAKE THIS DAY YOURS</span><div className="detail-price" aria-live="polite">{option.price !== null ? <><span>From</span><strong>${option.price}</strong><span>USD {option.priceUnit === 'person' ? '/ person' : '· starting rate'}</span></> : <strong className="quote-heading">Your day.<br />Your personal quote.</strong>}</div><p className="detail-price-description">{option.description}</p><label>Choose your option<select aria-label="Tour option or pickup city" value={option.id} onChange={event => onBookingChange({ optionId: event.target.value })}>{tour.options.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label><div className="form-row"><label>Preferred date<input aria-label="Tour date" type="date" min={localToday()} value={booking.date} onChange={event => onBookingChange({ date: event.target.value })} /></label><label>Travellers<select aria-label="Tour travellers" value={booking.guests} onChange={event => onBookingChange({ guests: Number(event.target.value) })}>{[1, 2, 3, 4, 5, 6, 7, 8].map(n => <option key={n} value={n} disabled={n < option.minGuests}>{n} {n === 1 ? 'person' : 'people'}</option>)}</select></label></div>{option.minGuests > 1 && <p className="form-hint">A minimum of {option.minGuests} participants applies.</p>}<a className="button button-green detail-book-button" href={bookingLink(booking, tour)} target="_blank" rel="noopener noreferrer"><WhatsAppIcon size={19} /> Book via WhatsApp <ArrowUpRight size={16} /></a><span className="detail-enquiry-note"><Check size={13} /> Enquire first. We confirm every detail with you.</span><div className="gyg-link">{gygUrl ? <a href={gygUrl} target="_blank" rel="noopener noreferrer">View on GetYourGuide <ArrowUpRight size={13} /></a> : <a href={whatsappLink(`Hello Zenvora! Could you share the GetYourGuide listing for ${tour.name}, if available?`)} target="_blank" rel="noopener noreferrer">Prefer GetYourGuide? Ask for the listing <ArrowUpRight size={13} /></a>}</div></div><div className="detail-help"><WhatsAppIcon size={18} /><p>Not quite your day?<br /><a href={whatsappLink(`Hello Zenvora! I’d like to customise the ${tour.shortName} experience.`)} target="_blank" rel="noopener noreferrer">Let’s make it more you.</a></p></div></aside>
}

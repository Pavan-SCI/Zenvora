import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowUpRight, Check, MessageCircle } from 'lucide-react'
import { tours } from '../data/tours'
import { bookingLink, localToday } from '../lib/booking'
import type { BookingDetails } from '../types'
import { Reveal } from './Reveal'
import { ScrollSection } from './ScrollSection'
import { TextReveal } from './TextReveal'
import { WhatsAppIcon } from './WhatsAppIcon'

interface Props { booking: BookingDetails; onBookingChange: (patch: Partial<BookingDetails>) => void }

export function BookingForm({ booking, onBookingChange }: Props) {
  const [prepared, setPrepared] = useState(false)
  const linkRef = useRef<HTMLAnchorElement>(null)
  const tour = tours.find(item => item.id === booking.tourId) ?? tours[0]
  const option = tour.options.find(item => item.id === booking.optionId) ?? tour.options[0]
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPrepared(true)
    linkRef.current?.click()
  }
  return <ScrollSection id="plan-your-trip" className="booking-section" effect="curtain"><div className="container booking-layout"><Reveal className="booking-intro" direction="left"><span className="eyebrow"><span className="eyebrow-line" /> YOUR NEXT GOOD STORY</span><TextReveal lines={['Got a day?', 'Let’s make it', 'a great one.']} accentLine={2} /><p>A date, a place, a little daydream. Tell us what you have in mind and we’ll take it from there.</p><div className="booking-steps"><span><i>01</i> Share your plans</span><span><i>02</i> We shape your day together</span><span><i>03</i> Make some island memories</span></div><span className="booking-personal-note"><MessageCircle size={18} /> A friendly conversation. No booking fees to enquire.</span></Reveal>
    <Reveal className="booking-form-card" effect="unfold" direction="right" delay={0.18}><div className="form-heading"><h3>Your adventure, your way.</h3><span>Let’s start with a few details.</span></div><form onSubmit={handleSubmit}>
      <label>Your name <span className="optional">(optional)</span><input name="name" autoComplete="given-name" placeholder="What should we call you?" value={booking.name} maxLength={100} onChange={event => { setPrepared(false); onBookingChange({ name: event.target.value }) }} /></label>
      <label>Which experience is calling?<select name="tour" value={tour.id} onChange={event => { const next = tours.find(item => item.id === event.target.value)!; setPrepared(false); onBookingChange({ tourId: next.id, optionId: next.options[0].id, guests: Math.max(booking.guests, next.options[0].minGuests) }) }}>{tours.map(item => <option key={item.id} value={item.id}>{item.shortName}</option>)}</select></label>
      <label>Pickup / experience option<select name="option" value={option.id} onChange={event => { setPrepared(false); onBookingChange({ optionId: event.target.value }) }}>{tour.options.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
      <div className="form-row"><label>Preferred date<input type="date" name="date" min={localToday()} value={booking.date} onChange={event => { setPrepared(false); onBookingChange({ date: event.target.value }) }} aria-describedby="flexible-date-note" /></label><label>Travellers<select name="guests" value={booking.guests} onChange={event => { setPrepared(false); onBookingChange({ guests: Number(event.target.value) }) }}>{[1, 2, 3, 4, 5, 6, 7, 8].map(n => <option key={n} value={n} disabled={n < option.minGuests}>{n} {n === 1 ? 'person' : 'people'}</option>)}</select></label></div>
      <span className="form-hint" id="flexible-date-note">Dates flexible? You can leave the date open.</span>
      <label>Anything else? <span className="optional">(optional)</span><textarea name="notes" rows={2} placeholder="Your hotel, a special occasion, or something you’d love to see…" maxLength={1500} value={booking.notes} onChange={event => { setPrepared(false); onBookingChange({ notes: event.target.value }) }} /></label>
      <button type="submit" className="button button-green form-submit"><WhatsAppIcon size={19} /> Start the conversation <ArrowUpRight size={18} /></button>
      <p className="form-reassurance"><Check size={13} /> Opens WhatsApp · no payment or commitment</p>
      <a ref={linkRef} href={bookingLink(booking)} target="_blank" rel="noopener noreferrer" className={prepared ? 'prepared-link' : 'sr-only'} tabIndex={prepared ? 0 : -1} aria-hidden={!prepared}>{prepared ? 'Message ready. Tap here if WhatsApp didn’t open.' : 'Open prepared WhatsApp enquiry'}</a>
      {prepared && <span className="sr-only" role="status">Your enquiry is ready. Complete and send it in WhatsApp.</span>}
    </form></Reveal></div></ScrollSection>
}

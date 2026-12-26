import { useState } from 'react'
import { AnimatePresence } from 'motion/react'
import { ArrowUpRight, Leaf, MapPin, Plus, Sparkles, Waves, X } from 'lucide-react'
import { Hero } from '../components/Hero'
import { TourCard } from '../components/TourCard'
import { WhyBookDirect } from '../components/WhyBookDirect'
import { StorySection } from '../components/StorySection'
import { BookingForm } from '../components/BookingForm'
import { FaqAccordion } from '../components/FaqAccordion'
import { Reveal } from '../components/Reveal'
import { ScrollSection } from '../components/ScrollSection'
import { TextReveal } from '../components/TextReveal'
import { ScrollQuote } from '../components/ScrollQuote'
import { useAdminMode } from '../contexts/AdminModeContext'
import { useSiteData } from '../contexts/SiteDataContext'
import { categories } from '../data/tours'
import type { BookingDetails, Category } from '../types'

interface Props { booking: BookingDetails; onBookingChange: (patch: Partial<BookingDetails>) => void }

export function HomePage({ booking, onBookingChange: updateBooking }: Props) {
  const { tours: publicTours } = useSiteData()
  const { editMode, adminTours, openAddTour } = useAdminMode()
  const tours = editMode && adminTours.length > 0 ? adminTours : publicTours
  const [category, setCategory] = useState<Category>('All experiences')
  const [destination, setDestination] = useState('all')

  function findTours(value: string) {
    setDestination(value)
    setCategory('All experiences')
    const tour = tours.find(item => item.id === value)
    if (tour) updateBooking({ tourId: tour.id, optionId: tour.options[0].id })
    document.getElementById('experiences')?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
  }

  const filteredTours = tours.filter(
    tour => (category === 'All experiences' || tour.category === category) && (destination === 'all' || tour.id === destination)
  )

  return (
    <main id="main-content" className="home-page">
      <Hero booking={booking} onBookingChange={updateBooking} onFind={findTours} />
      <ScrollSection id="experiences" className="experiences-section container section-space" effect="lift">
        <div className="section-heading">
          <div>
            <Reveal><span className="eyebrow"><span className="eyebrow-line" /> LITTLE JOURNEYS, LASTING MEMORIES</span></Reveal>
            <TextReveal lines={['Find your kind of extraordinary.']} />
          </div>
          <Reveal delay={0.15} direction="right">
            <p>From sacred cities to mist-covered hills.<br />Handpicked days, made a little more personal.</p>
          </Reveal>
        </div>

        <Reveal className="experience-toolbar">
          <div className="category-filters" role="group" aria-label="Filter experiences">
            {categories.map((item, index) => {
              const Icon = [Sparkles, MapPin, Leaf, Waves][index]
              return (
                <button
                  key={item}
                  aria-pressed={category === item}
                  className={category === item ? 'active' : ''}
                  onClick={() => { setCategory(item); setDestination('all') }}
                >
                  <Icon size={15} />{item}
                </button>
              )
            })}
          </div>
          <span className="tour-count" aria-live="polite">
            {filteredTours.length} {filteredTours.length === 1 ? 'experience' : 'experiences'}
          </span>
        </Reveal>

        {destination !== 'all' && (
          <div className="filter-notice">
            Showing {tours.find(item => item.id === destination)?.shortName}
            <button onClick={() => setDestination('all')}>Show all <X size={13} /></button>
          </div>
        )}

        <div className="tours-grid">
          <AnimatePresence>
            {filteredTours.map((tour, index) => (
              <TourCard key={tour.id} tour={tour} index={index} />
            ))}
          </AnimatePresence>
          {editMode && (
            <button type="button" className="inline-admin-add-card" onClick={openAddTour}>
              <span className="inline-admin-add-icon" aria-hidden="true">
                <Plus size={24} />
              </span>
              <strong>Add new tour</strong>
              <span>Create a new Sri Lanka experience directly on the site</span>
            </button>
          )}
        </div>

        <Reveal className="custom-tour-note">
          <span><span className="note-spark">✧</span> A different place in mind? Your perfect day doesn’t have to be on this list.</span>
          <a href="#plan-your-trip" className="text-link">Let’s tailor something <ArrowUpRight size={16} /></a>
        </Reveal>
      </ScrollSection>

      <WhyBookDirect />
      <StorySection />
      <ScrollQuote />
      <BookingForm booking={booking} onBookingChange={updateBooking} />
      <FaqAccordion />
      <Reveal effect="unfold">
        <div className="closing-banner">
          <div className="container">
            <span>Good days start with a little <em>ayubowan.</em></span>
            <a href="#plan-your-trip" aria-label="Start planning your Zenvora experience"><ArrowUpRight size={28} /></a>
          </div>
        </div>
      </Reveal>
    </main>
  )
}

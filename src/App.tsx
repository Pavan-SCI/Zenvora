import { lazy, Suspense, useCallback, useState } from 'react'
import { LazyMotion, domAnimation } from 'motion/react'
import { Route, Routes } from 'react-router-dom'
import { Navbar } from './components/Navbar'
import { Footer } from './components/Footer'
import { FloatingWhatsApp } from './components/FloatingWhatsApp'
import { CinematicMotionProvider, ScrollProgress } from './components/CinematicMotion'
import { PageEffects } from './components/PageEffects'
import { HomePage } from './pages/HomePage'
import { NotFoundPage } from './pages/NotFoundPage'
import { tours } from './data/tours'
import type { BookingDetails } from './types'

const TourPage = lazy(() => import('./pages/TourPage'))

export default function App() {
  const [booking, setBooking] = useState<BookingDetails>({ tourId: tours[0].id, optionId: tours[0].options[0].id, date: '', guests: 2, name: '', notes: '' })
  const updateBooking = useCallback((patch: Partial<BookingDetails>) => {
    setBooking(previous => {
      const next = { ...previous, ...patch }
      const tour = tours.find(item => item.id === next.tourId) ?? tours[0]
      const option = tour.options.find(item => item.id === next.optionId) ?? tour.options[0]
      return { ...next, optionId: option.id, guests: Math.max(next.guests, option.minGuests) }
    })
  }, [])

  return <LazyMotion features={domAnimation}><CinematicMotionProvider><ScrollProgress />
    <a href="#main-content" className="skip-link">Skip to content</a>
    <Navbar />
    <Suspense fallback={<main id="main-content" className="page-loading container" role="status">Opening your next adventure…</main>}>
      <PageEffects />
      <Routes>
        <Route path="/" element={<HomePage booking={booking} onBookingChange={updateBooking} />} />
        <Route path="/tours/:tourId" element={<TourPage booking={booking} onBookingChange={updateBooking} />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
    <Footer />
    <FloatingWhatsApp />
  </CinematicMotionProvider></LazyMotion>
}

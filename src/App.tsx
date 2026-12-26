import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { LazyMotion, domAnimation } from 'motion/react'
import { Route, Routes, useLocation } from 'react-router-dom'
import { Navbar } from './components/Navbar'
import { Footer } from './components/Footer'
import { FloatingWhatsApp } from './components/FloatingWhatsApp'
import { CinematicMotionProvider, ScrollProgress } from './components/CinematicMotion'
import { PageEffects } from './components/PageEffects'
import { ErrorBoundary } from './components/ErrorBoundary'
import { AuthModal } from './components/AuthModal'
import { AdminToolbar } from './components/admin/AdminToolbar'
import { AdminModeProvider } from './contexts/AdminModeContext'
import { AuthProvider, useAuth } from './contexts/AuthContext'
import { SiteDataProvider, useSiteData } from './contexts/SiteDataContext'
import { HomePage } from './pages/HomePage'
import { NotFoundPage } from './pages/NotFoundPage'
import { clampGuestCount, getTourGuestBounds } from './lib/pricing'
import { applyProfileAutoFill } from './lib/profile'
import type { BookingDetails } from './types'

const TourPage = lazy(() => import('./pages/TourPage'))
const AccountPage = lazy(() => import('./pages/AccountPage'))
const AdminPage = lazy(() => import('./pages/AdminPage'))

function AppRoutes() {
  const { tours } = useSiteData()
  const { user, profile, isAdmin } = useAuth()
  const location = useLocation()
  const hideChrome = location.pathname.startsWith('/zenvora-desk') && !isAdmin
  const previousUidRef = useRef<string | null>(null)

  const [booking, setBooking] = useState<BookingDetails>({
    tourId: tours[0]?.id ?? 'kandy',
    optionId: tours[0]?.options[0]?.id ?? 'kandy-base',
    date: '',
    guests: 2,
    name: '',
    email: '',
    phone: '',
    notes: '',
  })

  const userUid = user?.uid ?? null
  const userDisplayName = user?.displayName ?? null
  const userEmail = user?.email ?? null

  const updateBooking = useCallback(
    (patch: Partial<BookingDetails>) => {
      setBooking(previous => {
        const next = { ...previous, ...patch }
        const tour = tours.find(item => item.id === next.tourId) ?? tours[0]
        const resolvedTourId = tour ? tour.id : next.tourId
        const option = tour ? (tour.options.find(item => item.id === next.optionId) ?? tour.options[0]) : undefined
        const resolvedOptionId = option ? option.id : next.optionId
        const resolvedGuests = tour && option
          ? clampGuestCount(next.guests, ...(() => {
              const { min, max } = getTourGuestBounds(tour, option)
              return [min, max] as const
            })())
          : next.guests

        const unchanged =
          previous.tourId === resolvedTourId &&
          previous.optionId === resolvedOptionId &&
          previous.date === next.date &&
          previous.guests === resolvedGuests &&
          previous.name === next.name &&
          previous.email === next.email &&
          previous.phone === next.phone &&
          previous.notes === next.notes

        if (unchanged) return previous

        return {
          ...next,
          tourId: resolvedTourId,
          optionId: resolvedOptionId,
          guests: resolvedGuests,
        }
      })
    },
    [tours]
  )

  // Auto-fill booking fields from signed-in user profile, and clear PII when signing out.
  useEffect(() => {
    const prevUid = previousUidRef.current
    previousUidRef.current = userUid

    if (!userUid) {
      if (prevUid) {
        setBooking(previous => {
          if (!previous.name && !previous.email && !previous.phone && !previous.notes) return previous
          return {
            ...previous,
            name: '',
            email: '',
            phone: '',
            notes: '',
          }
        })
      }
      return
    }

    setBooking(previous => {
      const patch = applyProfileAutoFill(previous, profile, {
        displayName: userDisplayName,
        email: userEmail,
      })
      if (Object.keys(patch).length === 0) return previous
      const next = { ...previous, ...patch }
      const tour = tours.find(item => item.id === next.tourId) ?? tours[0]
      if (!tour) return next
      const option = tour.options.find(item => item.id === next.optionId) ?? tour.options[0]
      const { min, max } = getTourGuestBounds(tour, option)
      return {
        ...next,
        guests: clampGuestCount(next.guests, min, max),
      }
    })
  }, [userUid, userDisplayName, userEmail, profile, tours])

  return (
    <LazyMotion features={domAnimation}>
      <CinematicMotionProvider>
        {!hideChrome && <ScrollProgress />}
        <a href="#main-content" className="skip-link">Skip to content</a>
        {!hideChrome && <Navbar />}
        <Suspense fallback={<main id="main-content" className="page-loading container" role="status">Loading…</main>}>
          <PageEffects />
          <Routes>
            <Route path="/" element={<HomePage booking={booking} onBookingChange={updateBooking} />} />
            <Route path="/tours/:tourId" element={<TourPage booking={booking} onBookingChange={updateBooking} />} />
            <Route path="/account" element={<AccountPage />} />
            <Route path="/zenvora-desk" element={<AdminPage booking={booking} onBookingChange={updateBooking} />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
        {!hideChrome && <Footer />}
        {!hideChrome && <FloatingWhatsApp />}
        <AuthModal />
        <AdminToolbar />
      </CinematicMotionProvider>
    </LazyMotion>
  )
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <SiteDataProvider>
          <AdminModeProvider>
            <AppRoutes />
          </AdminModeProvider>
        </SiteDataProvider>
      </AuthProvider>
    </ErrorBoundary>
  )
}

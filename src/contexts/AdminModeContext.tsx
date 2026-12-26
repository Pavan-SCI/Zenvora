import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { useAuth } from './AuthContext'
import { useSiteData } from './SiteDataContext'
import {
  deleteHeroSlide,
  deleteTour,
  fetchAllHeroSlidesAdmin,
  fetchAllToursAdmin,
  fetchBookingsAdmin,
  saveHeroSlide,
  saveTour,
  seedDefaultContent,
} from '../lib/firestoreService'
import type { BookingRecord, HeroSlide, Tour } from '../types'

interface ModalState {
  type: 'slide' | 'tour' | 'bookings' | 'media' | 'story'
  slide?: HeroSlide | null
  tour?: Tour | null
}

interface AdminModeState {
  isAdmin: boolean
  editMode: boolean
  setEditMode: (value: boolean) => void
  adminSlides: HeroSlide[]
  adminTours: Tour[]
  bookings: BookingRecord[]
  pendingCount: number
  needsSeed: boolean
  loadingAdmin: boolean
  seeding: boolean
  busyKey: string | null
  toast: { type: 'ok' | 'error'; text: string } | null
  clearToast: () => void
  refreshAdminData: () => Promise<void>
  seedDefaults: () => Promise<void>
  openAddSlide: () => void
  openEditSlide: (slide: HeroSlide) => void
  toggleSlideActive: (slide: HeroSlide) => Promise<void>
  moveSlide: (slides: HeroSlide[], index: number, direction: -1 | 1) => Promise<void>
  removeSlide: (id: string) => Promise<void>
  openAddTour: () => void
  openEditTour: (tour: Tour) => void
  toggleTourActive: (tour: Tour) => Promise<void>
  removeTour: (id: string) => Promise<void>
  openBookings: () => void
  openMedia: () => void
  openStoryPhoto: () => void
  notify: (type: 'ok' | 'error', text: string) => void
  closeModal: () => void
  modal: ModalState | null
}

const AdminModeContext = createContext<AdminModeState | null>(null)

export function AdminModeProvider({ children }: { children: ReactNode }) {
  const { authReady, isAdmin } = useAuth()
  const { refreshPublicContent } = useSiteData()

  const [editMode, setEditMode] = useState(true)
  const [adminSlides, setAdminSlides] = useState<HeroSlide[]>([])
  const [adminTours, setAdminTours] = useState<Tour[]>([])
  const [bookings, setBookings] = useState<BookingRecord[]>([])
  const [loadingAdmin, setLoadingAdmin] = useState(false)
  const [seeding, setSeeding] = useState(false)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [toast, setToast] = useState<{ type: 'ok' | 'error'; text: string } | null>(null)
  const [modal, setModal] = useState<ModalState | null>(null)

  const clearToast = useCallback(() => setToast(null), [])

  const showToast = useCallback((type: 'ok' | 'error', text: string) => {
    setToast({ type, text })
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 4500)
    return () => window.clearTimeout(timer)
  }, [toast])

  const refreshAdminData = useCallback(async () => {
    if (!isAdmin) return
    setLoadingAdmin(true)
    try {
      const [slidesData, toursData, bookingsData] = await Promise.all([
        fetchAllHeroSlidesAdmin(),
        fetchAllToursAdmin(),
        fetchBookingsAdmin(),
      ])
      setAdminSlides(slidesData)
      setAdminTours(toursData)
      setBookings(bookingsData)
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to load admin data.')
    } finally {
      setLoadingAdmin(false)
    }
  }, [isAdmin, showToast])

  useEffect(() => {
    if (authReady && isAdmin) {
      setEditMode(true)
      void refreshAdminData()
    } else if (authReady && !isAdmin) {
      setAdminSlides([])
      setAdminTours([])
      setBookings([])
      setModal(null)
    }
  }, [authReady, isAdmin, refreshAdminData])

  const syncAfterChange = useCallback(async () => {
    await Promise.all([refreshAdminData(), refreshPublicContent(true)])
  }, [refreshAdminData, refreshPublicContent])

  const seedDefaults = useCallback(async () => {
    setSeeding(true)
    try {
      const result = await seedDefaultContent()
      if (result.slidesSeeded === 0 && result.toursSeeded === 0) {
        showToast('ok', 'Starter content is already synced in Firestore.')
      } else {
        showToast('ok', `Synced ${result.slidesSeeded} hero photos and ${result.toursSeeded} tours.`)
      }
      await syncAfterChange()
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to sync starter content.')
    } finally {
      setSeeding(false)
    }
  }, [showToast, syncAfterChange])

  const ensureSlidesSynced = useCallback(async () => {
    if (adminSlides.length === 0) {
      await seedDefaultContent()
      await syncAfterChange()
    }
  }, [adminSlides.length, syncAfterChange])

  const ensureToursSynced = useCallback(async () => {
    if (adminTours.length === 0) {
      await seedDefaultContent()
      await syncAfterChange()
    }
  }, [adminTours.length, syncAfterChange])

  const openAddSlide = useCallback(() => {
    setModal({ type: 'slide', slide: null })
  }, [])

  const openEditSlide = useCallback(
    (slide: HeroSlide) => {
      if (adminSlides.length === 0) {
        showToast('ok', 'Click "Sync starter content" first so default photos can be edited in Firestore.')
        return
      }
      setModal({ type: 'slide', slide })
    },
    [adminSlides.length, showToast]
  )

  const toggleSlideActive = useCallback(
    async (slide: HeroSlide) => {
      setBusyKey(`slide:${slide.id}`)
      try {
        await ensureSlidesSynced()
        await saveHeroSlide({ ...slide, active: !slide.active }, false)
        showToast('ok', slide.active ? `"${slide.name}" hidden from guests.` : `"${slide.name}" is now visible.`)
        await syncAfterChange()
      } catch (err) {
        showToast('error', err instanceof Error ? err.message : 'Unable to update slide visibility.')
      } finally {
        setBusyKey(null)
      }
    },
    [ensureSlidesSynced, showToast, syncAfterChange]
  )

  const moveSlide = useCallback(
    async (slides: HeroSlide[], index: number, direction: -1 | 1) => {
      const targetIndex = index + direction
      if (targetIndex < 0 || targetIndex >= slides.length) return
      const current = slides[index]
      const target = slides[targetIndex]
      setBusyKey(`slide:${current.id}`)
      try {
        await ensureSlidesSynced()
        await saveHeroSlide({ ...current, order: targetIndex }, false)
        await saveHeroSlide({ ...target, order: index }, false)
        showToast('ok', `Moved "${current.name}".`)
        await syncAfterChange()
      } catch (err) {
        showToast('error', err instanceof Error ? err.message : 'Unable to reorder hero slides.')
      } finally {
        setBusyKey(null)
      }
    },
    [ensureSlidesSynced, showToast, syncAfterChange]
  )

  const removeSlide = useCallback(
    async (id: string) => {
      setBusyKey(`slide:${id}`)
      try {
        await ensureSlidesSynced()
        await deleteHeroSlide(id)
        showToast('ok', 'Hero photo removed.')
        await syncAfterChange()
      } catch (err) {
        showToast('error', err instanceof Error ? err.message : 'Unable to remove hero photo.')
      } finally {
        setBusyKey(null)
      }
    },
    [ensureSlidesSynced, showToast, syncAfterChange]
  )

  const openAddTour = useCallback(() => {
    setModal({ type: 'tour', tour: null })
  }, [])

  const openEditTour = useCallback(
    (tour: Tour) => {
      if (adminTours.length === 0) {
        showToast('ok', 'Click "Sync starter content" first so default tours can be edited in Firestore.')
        return
      }
      setModal({ type: 'tour', tour })
    },
    [adminTours.length, showToast]
  )

  const toggleTourActive = useCallback(
    async (tour: Tour) => {
      setBusyKey(`tour:${tour.id}`)
      try {
        await ensureToursSynced()
        const currentlyActive = tour.active ?? true
        await saveTour({ ...tour, active: !currentlyActive }, false)
        showToast('ok', currentlyActive ? `"${tour.shortName}" hidden from guests.` : `"${tour.shortName}" published.`)
        await syncAfterChange()
      } catch (err) {
        showToast('error', err instanceof Error ? err.message : 'Unable to update tour visibility.')
      } finally {
        setBusyKey(null)
      }
    },
    [ensureToursSynced, showToast, syncAfterChange]
  )

  const removeTour = useCallback(
    async (id: string) => {
      setBusyKey(`tour:${id}`)
      try {
        await ensureToursSynced()
        await deleteTour(id)
        showToast('ok', 'Tour deleted.')
        await syncAfterChange()
      } catch (err) {
        showToast('error', err instanceof Error ? err.message : 'Unable to delete tour.')
      } finally {
        setBusyKey(null)
      }
    },
    [ensureToursSynced, showToast, syncAfterChange]
  )

  const openBookings = useCallback(() => setModal({ type: 'bookings' }), [])
  const openMedia = useCallback(() => setModal({ type: 'media' }), [])
  const openStoryPhoto = useCallback(() => setModal({ type: 'story' }), [])
  const closeModal = useCallback(() => setModal(null), [])

  const pendingCount = bookings.filter(b => b.status === 'pending').length
  const needsSeed = isAdmin && !loadingAdmin && (adminSlides.length === 0 || adminTours.length === 0)

  return (
    <AdminModeContext.Provider
      value={{
        isAdmin,
        editMode: isAdmin && editMode,
        setEditMode,
        adminSlides,
        adminTours,
        bookings,
        pendingCount,
        needsSeed,
        loadingAdmin,
        seeding,
        busyKey,
        toast,
        clearToast,
        refreshAdminData,
        seedDefaults,
        openAddSlide,
        openEditSlide,
        toggleSlideActive,
        moveSlide,
        removeSlide,
        openAddTour,
        openEditTour,
        toggleTourActive,
        removeTour,
        openBookings,
        openMedia,
        openStoryPhoto,
        notify: showToast,
        closeModal,
        modal,
      }}
    >
      {children}
    </AdminModeContext.Provider>
  )
}

export function useAdminMode() {
  const ctx = useContext(AdminModeContext)
  if (!ctx) throw new Error('useAdminMode must be used inside AdminModeProvider')
  return ctx
}

import { useNavigate } from 'react-router-dom'
import { Database, Eye, ImagePlus, Images, LogOut, Pencil, Plus, TicketCheck, X } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import { useAdminMode } from '../../contexts/AdminModeContext'
import { useSiteData } from '../../contexts/SiteDataContext'
import { BookingManager } from './BookingManager'
import { HeroSlideModal } from './HeroSlideModal'
import { MediaManagerDrawer } from './MediaManagerDrawer'
import { StoryPhotoModal } from './StoryPhotoModal'
import { TourModal } from './TourModal'

export function AdminToolbar() {
  const { signOutUser } = useAuth()
  const { refreshPublicContent, storyMedia } = useSiteData()
  const navigate = useNavigate()
  const {
    isAdmin,
    editMode,
    setEditMode,
    adminSlides,
    adminTours,
    bookings,
    pendingCount,
    needsSeed,
    seeding,
    toast,
    clearToast,
    notify,
    refreshAdminData,
    seedDefaults,
    openAddSlide,
    openAddTour,
    openBookings,
    openMedia,
    closeModal,
    modal,
  } = useAdminMode()

  if (!isAdmin) return null

  const handleSaved = async () => {
    await Promise.all([refreshAdminData(), refreshPublicContent(true)])
  }

  return (
    <>
      {toast && (
        <div className={`studio-toast is-${toast.type}`} role="status">
          <span>{toast.text}</span>
          <button type="button" aria-label="Dismiss message" onClick={clearToast}>
            <X size={14} />
          </button>
        </div>
      )}

      <aside className="studio-bar" aria-label="Zenvora Studio controls">
        <div className="studio-bar-brand">
          <span className="studio-dot" aria-hidden="true" />
          <strong>Studio</strong>
        </div>

        <div className="studio-bar-divider" aria-hidden="true" />

        <button
          type="button"
          className={`studio-bar-btn${editMode ? ' is-active' : ''}`}
          onClick={() => setEditMode(!editMode)}
          title={editMode ? 'Preview as guest' : 'Return to edit mode'}
        >
          {editMode ? <Pencil size={14} /> : <Eye size={14} />}
          <span>{editMode ? 'Editing' : 'Preview'}</span>
        </button>

        {needsSeed && (
          <button
            type="button"
            className="studio-bar-btn studio-bar-accent"
            disabled={seeding}
            onClick={seedDefaults}
          >
            <Database size={14} />
            <span>{seeding ? 'Syncing…' : 'Sync starter content'}</span>
          </button>
        )}

        <button type="button" className="studio-bar-btn" onClick={openAddSlide}>
          <ImagePlus size={14} />
          <span className="studio-hide-sm">Hero photo</span>
        </button>

        <button type="button" className="studio-bar-btn" onClick={openAddTour}>
          <Plus size={14} />
          <span className="studio-hide-sm">Add tour</span>
        </button>

        <button type="button" className="studio-bar-btn" onClick={openMedia}>
          <Images size={14} />
          <span className="studio-hide-sm">Media</span>
        </button>

        <button type="button" className="studio-bar-btn" onClick={openBookings}>
          <TicketCheck size={14} />
          <span className="studio-hide-sm">Bookings</span>
          {pendingCount > 0 && <span className="studio-bar-badge">{pendingCount}</span>}
        </button>

        <div className="studio-bar-divider" aria-hidden="true" />

        <button
          type="button"
          className="studio-bar-btn studio-bar-exit"
          onClick={async () => {
            await signOutUser()
            navigate('/')
          }}
          title="Sign out of Studio"
          aria-label="Sign out of Studio"
        >
          <LogOut size={14} />
        </button>
      </aside>

      {modal?.type === 'slide' && (
        <HeroSlideModal
          slide={modal.slide ?? null}
          nextOrder={adminSlides.length}
          onClose={closeModal}
          onSaved={handleSaved}
          onOpenMediaSettings={openMedia}
        />
      )}

      {modal?.type === 'tour' && (
        <TourModal
          tour={modal.tour ?? null}
          nextOrder={adminTours.length}
          onClose={closeModal}
          onSaved={async () => {
            await handleSaved()
          }}
          onOpenMediaSettings={openMedia}
        />
      )}

      {modal?.type === 'story' && (
        <StoryPhotoModal
          initialUrl={storyMedia.url}
          initialAlt={storyMedia.alt}
          onClose={closeModal}
          onOpenMediaSettings={openMedia}
          onSaved={async (_url, _alt, syncedToCloud) => {
            await refreshPublicContent(true)
            notify(
              'ok',
              syncedToCloud
                ? 'Story photo updated across the site.'
                : 'Story photo saved locally. Publish updated Firestore rules to sync globally.'
            )
          }}
        />
      )}

      {modal?.type === 'media' && (
        <MediaManagerDrawer onClose={closeModal} onNotify={notify} />
      )}

      {modal?.type === 'bookings' && (
        <div
          className="studio-drawer-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Customer bookings"
          onClick={event => {
            if (event.target === event.currentTarget) closeModal()
          }}
        >
          <div className="studio-drawer">
            <header className="studio-drawer-head">
              <div>
                <span className="eyebrow">Zenvora management</span>
                <h2>Customer bookings</h2>
              </div>
              <button type="button" className="admin-icon-btn" aria-label="Close bookings drawer" onClick={closeModal}>
                <X size={20} />
              </button>
            </header>
            <div className="studio-drawer-body">
              <BookingManager bookings={bookings} onChanged={handleSaved} />
            </div>
          </div>
        </div>
      )}
    </>
  )
}

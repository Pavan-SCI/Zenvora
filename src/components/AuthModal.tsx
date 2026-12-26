import { useEffect } from 'react'
import { AnimatePresence, m } from 'motion/react'
import { X } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { AuthPanel } from './AuthPanel'

export function AuthModal() {
  const { authModalOpen, authModalMode, closeAuthModal } = useAuth()

  useEffect(() => {
    if (!authModalOpen) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeAuthModal()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [authModalOpen, closeAuthModal])

  return (
    <AnimatePresence>
      {authModalOpen && (
        <m.div
          className="auth-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Sign in to Zenvora"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={event => {
            if (event.target === event.currentTarget) closeAuthModal()
          }}
        >
          <m.div
            className="auth-modal-dialog"
            initial={{ opacity: 0, y: 18, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.97 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          >
            <button
              type="button"
              className="auth-modal-close"
              aria-label="Close sign in dialog"
              onClick={closeAuthModal}
            >
              <X size={18} />
            </button>
            <AuthPanel initialMode={authModalMode} onSuccess={closeAuthModal} />
          </m.div>
        </m.div>
      )}
    </AnimatePresence>
  )
}

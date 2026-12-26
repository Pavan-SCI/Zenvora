import { Link } from 'react-router-dom'
import { ArrowLeft, LogOut, ShieldCheck } from 'lucide-react'
import { Admin2faChallenge } from '../components/Admin2faChallenge'
import { useAuth } from '../contexts/AuthContext'
import { HomePage } from './HomePage'
import type { BookingDetails } from '../types'

interface Props {
  booking: BookingDetails
  onBookingChange: (patch: Partial<BookingDetails>) => void
}

export default function AdminPage({ booking, onBookingChange }: Props) {
  const {
    user,
    authReady,
    isAdmin,
    admin2faRequired,
    authError,
    signInWithGoogle,
    signInWithGoogleRedirect,
    signOutUser,
  } = useAuth()
  const isStandaloneTab = typeof window !== 'undefined' && window.top === window.self

  if (!authReady) {
    return (
      <main id="main-content" className="admin-shell">
        <div className="admin-auth-card">
          <p>Checking access…</p>
        </div>
      </main>
    )
  }

  if (!user) {
    return (
      <main id="main-content" className="admin-shell">
        <div className="admin-auth-card">
          <span className="eyebrow admin-eyebrow">Zenvora management</span>
          <h1>Admin sign in</h1>
          <p>Sign in with your authorized Google account. A 6-digit verification code will be sent to your email before Admin Studio unlocks.</p>
          {authError && <div className="admin-banner admin-banner-error" role="alert">{authError}</div>}
          <button type="button" className="button button-green admin-signin-btn" onClick={signInWithGoogle}>
            <ShieldCheck size={18} /> Continue with Google
          </button>
          {isStandaloneTab ? (
            <button
              type="button"
              className="admin-link-btn"
              style={{ marginTop: '14px' }}
              onClick={signInWithGoogleRedirect}
            >
              Popup closing? Try redirect sign-in instead
            </button>
          ) : (
            <p className="form-hint" style={{ marginTop: '14px' }}>
              For the most reliable Google sign-in, open this app’s <code>/zenvora-desk</code> URL in a new browser tab.
            </p>
          )}
          <Link to="/" className="admin-back-inline">
            <ArrowLeft size={15} /> Return to Zenvora website
          </Link>
        </div>
      </main>
    )
  }

  if (admin2faRequired) {
    return <Admin2faChallenge autoSend />
  }

  if (!isAdmin) {
    return (
      <main id="main-content" className="admin-shell">
        <div className="admin-auth-card">
          <span className="eyebrow admin-eyebrow">Access restricted</span>
          <h1>Admin account required</h1>
          <p>
            Signed in as <strong>{user.email}</strong>, which does not have administrator permissions for Zenvora.
          </p>
          <div className="admin-auth-actions">
            <button type="button" className="button button-green" onClick={signOutUser}>
              <LogOut size={16} /> Sign out
            </button>
            <Link to="/" className="admin-btn-quiet">
              <ArrowLeft size={15} /> Back to website
            </Link>
          </div>
        </div>
      </main>
    )
  }

  return <HomePage booking={booking} onBookingChange={onBookingChange} />
}

import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { AlertCircle, Check, CheckCircle2, Eye, EyeOff, KeyRound, Loader2 } from 'lucide-react'
import { Admin2faChallenge } from './Admin2faChallenge'
import { useAuth } from '../contexts/AuthContext'
import type { AuthModalMode } from '../contexts/AuthContext'
import { LIMITS } from '../lib/validation'

interface AuthPanelProps {
  initialMode?: AuthModalMode
  heading?: string
  subheading?: string
  onSuccess?: () => void
  showBenefits?: boolean
}

type ViewMode = AuthModalMode | 'reset'

export function AuthPanel({
  initialMode = 'signin',
  heading,
  subheading,
  onSuccess,
  showBenefits = true,
}: AuthPanelProps) {
  const {
    admin2faRequired,
    authError,
    clearAuthError,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    sendPasswordReset,
  } = useAuth()

  const [view, setView] = useState<ViewMode>(initialMode)
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [resetSent, setResetSent] = useState(false)

  useEffect(() => {
    setView(initialMode)
    setResetSent(false)
  }, [initialMode])

  function switchView(next: ViewMode) {
    clearAuthError()
    setResetSent(false)
    setView(next)
  }

  async function handleGoogle() {
    clearAuthError()
    setSubmitting(true)
    const ok = await signInWithGoogle()
    setSubmitting(false)
    if (ok && onSuccess) onSuccess()
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setResetSent(false)
    setSubmitting(true)
    try {
      if (view === 'signin') {
        const ok = await signInWithEmail(email, password)
        if (ok && onSuccess) onSuccess()
      } else if (view === 'signup') {
        const ok = await signUpWithEmail(fullName, email, password)
        if (ok && onSuccess) onSuccess()
      } else {
        const ok = await sendPasswordReset(email)
        if (ok) setResetSent(true)
      }
    } finally {
      setSubmitting(false)
    }
  }

  const title =
    heading ??
    (view === 'signup'
      ? 'Create your Zenvora account'
      : view === 'reset'
      ? 'Reset your password'
      : 'Welcome back')

  const description =
    subheading ??
    (view === 'signup'
      ? 'Save your travel details once for faster booking and live trip status updates.'
      : view === 'reset'
      ? 'Enter your email and we will send a link to choose a new password.'
      : 'Sign in to auto-fill your booking details and check your trip confirmation status.')

  if (admin2faRequired) {
    return <Admin2faChallenge autoSend compact onVerified={onSuccess} />
  }

  return (
    <div className="auth-panel">
      <div className="auth-panel-head">
        <span className="eyebrow"><span className="eyebrow-line" /> TRAVELLER ACCOUNT</span>
        <h2>{title}</h2>
        <p>{description}</p>
      </div>

      {view !== 'reset' && (
        <div className="auth-tabs" role="tablist" aria-label="Account access">
          <button
            type="button"
            role="tab"
            aria-selected={view === 'signin'}
            className={`auth-tab ${view === 'signin' ? 'is-active' : ''}`}
            onClick={() => switchView('signin')}
          >
            Sign in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === 'signup'}
            className={`auth-tab ${view === 'signup' ? 'is-active' : ''}`}
            onClick={() => switchView('signup')}
          >
            Create account
          </button>
        </div>
      )}

      {authError && (
        <div className="auth-alert auth-alert-error" role="alert">
          <AlertCircle size={17} />
          <span>{authError}</span>
        </div>
      )}

      {resetSent && (
        <div className="auth-alert auth-alert-success" role="status">
          <CheckCircle2 size={17} />
          <span>Password reset link sent to <strong>{email.trim()}</strong>. Check your inbox (and spam folder).</span>
        </div>
      )}

      {view !== 'reset' && (
        <>
          <button
            type="button"
            className="auth-google-btn"
            onClick={handleGoogle}
            disabled={submitting}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82Z" />
              <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24Z" />
              <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09Z" />
              <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96Z" />
            </svg>
            Continue with Google
          </button>

          <div className="auth-divider">or with email</div>
        </>
      )}

      <form className="auth-form" onSubmit={handleSubmit}>
        {view === 'signup' && (
          <label className="auth-field">
            Full name
            <input
              type="text"
              autoComplete="name"
              required
              placeholder="Your full name"
              maxLength={LIMITS.profileName}
              value={fullName}
              onChange={event => setFullName(event.target.value)}
            />
          </label>
        )}

        <label className="auth-field">
          Email address
          <input
            type="email"
            autoComplete="email"
            required
            placeholder="you@example.com"
            maxLength={LIMITS.profileEmail}
            value={email}
            onChange={event => setEmail(event.target.value)}
          />
        </label>

        {view !== 'reset' && (
          <label className="auth-field">
            Password
            <span className="auth-input-wrap">
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete={view === 'signup' ? 'new-password' : 'current-password'}
                required
                minLength={view === 'signup' ? LIMITS.passwordMin : 1}
                maxLength={LIMITS.passwordMax}
                placeholder={view === 'signup' ? `At least ${LIMITS.passwordMin} characters` : 'Your password'}
                value={password}
                onChange={event => setPassword(event.target.value)}
                style={{ paddingRight: '42px' }}
              />
              <button
                type="button"
                className="auth-pw-toggle"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword(prev => !prev)}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </span>
          </label>
        )}

        <div className="auth-row-meta">
          {view === 'signin' ? (
            <button type="button" className="auth-link-btn" onClick={() => switchView('reset')}>
              Forgot password?
            </button>
          ) : view === 'reset' ? (
            <button type="button" className="auth-link-btn" onClick={() => switchView('signin')}>
              Back to sign in
            </button>
          ) : (
            <span style={{ color: '#6b7268' }}>No booking fees or obligations.</span>
          )}
        </div>

        <button type="submit" className="button button-green auth-submit-btn" disabled={submitting}>
          {submitting ? (
            <>
              <Loader2 size={17} className="spin" /> Please wait…
            </>
          ) : view === 'signup' ? (
            'Create account'
          ) : view === 'reset' ? (
            <>
              <KeyRound size={16} /> Send reset link
            </>
          ) : (
            'Sign in'
          )}
        </button>
      </form>

      {showBenefits && view !== 'reset' && (
        <div className="auth-benefits">
          <span><Check size={14} /> Auto-fill name, WhatsApp, hotel & preferences when booking</span>
          <span><Check size={14} /> Track every booking status — Pending, Confirmed & Completed</span>
          <span><Check size={14} /> Receive pickup timing & driver notes from our local team</span>
        </div>
      )}
    </div>
  )
}

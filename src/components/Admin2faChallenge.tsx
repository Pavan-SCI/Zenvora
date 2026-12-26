import { useCallback, useEffect, useRef, useState } from 'react'
import type { ClipboardEvent, FormEvent, KeyboardEvent } from 'react'
import { AlertCircle, CheckCircle2, Loader2, LogOut, Mail, RefreshCw, ShieldCheck } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'

const OTP_DIGITS = 6

interface Admin2faChallengeProps {
  /** Automatically send the first OTP email when the challenge mounts. */
  autoSend?: boolean
  /** Compact variant for inside modals/AuthPanel. */
  compact?: boolean
  onVerified?: () => void
  onCancel?: () => void
}

function maskEmailDisplay(email: string): string {
  const clean = email.trim()
  const atIndex = clean.indexOf('@')
  if (atIndex <= 1) return clean
  const local = clean.slice(0, atIndex)
  const domain = clean.slice(atIndex + 1)
  if (local.length <= 2) return `${local[0]}•@${domain}`
  return `${local.slice(0, 2)}${'•'.repeat(Math.max(3, Math.min(6, local.length - 3)))}${local.slice(-1)}@${domain}`
}

export function Admin2faChallenge({ autoSend = true, compact = false, onVerified, onCancel }: Admin2faChallengeProps) {
  const { user, requestAdmin2faCode, verifyAdmin2faCode, signOutUser } = useAuth()
  const [digits, setDigits] = useState<string[]>(() => Array(OTP_DIGITS).fill(''))
  const [sending, setSending] = useState(false)
  const [verifying, setVerifying] = useState(false)
  const [codeSent, setCodeSent] = useState(false)
  const [maskedEmail, setMaskedEmail] = useState(() => (user?.email ? maskEmailDisplay(user.email) : 'your admin email'))
  const [cooldownSec, setCooldownSec] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [configMissing, setConfigMissing] = useState(false)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)

  const inputRefs = useRef<(HTMLInputElement | null)[]>([])
  const autoSentRef = useRef(false)

  useEffect(() => {
    if (cooldownSec <= 0) return
    const timer = window.setTimeout(() => setCooldownSec(prev => Math.max(0, prev - 1)), 1000)
    return () => window.clearTimeout(timer)
  }, [cooldownSec])

  const sendCode = useCallback(async () => {
    setSending(true)
    setError(null)
    setStatusMessage(null)
    setConfigMissing(false)
    try {
      const result = await requestAdmin2faCode()
      if (result.ok) {
        setCodeSent(true)
        if (result.maskedEmail) setMaskedEmail(result.maskedEmail)
        setCooldownSec(result.resendAfterSec ?? 60)
        const targetLabel = result.maskedEmail ?? 'your admin email'
        setStatusMessage(`We sent a 6-digit code to ${targetLabel}. It expires in 5 minutes.`)
        inputRefs.current[0]?.focus()
        return
      }
      if (result.errorCode === 'EMAIL_NOT_CONFIGURED') {
        setConfigMissing(true)
      }
      if (result.retryAfterSec) {
        setCooldownSec(result.retryAfterSec)
      }
      setError(result.error ?? 'Unable to send the verification code right now.')
    } finally {
      setSending(false)
    }
  }, [requestAdmin2faCode])

  useEffect(() => {
    if (!autoSend || autoSentRef.current) return
    autoSentRef.current = true
    void sendCode()
  }, [autoSend, sendCode])

  const fullCode = digits.join('')

  async function handleVerify(event?: FormEvent) {
    event?.preventDefault()
    if (fullCode.length !== OTP_DIGITS) {
      setError('Enter all 6 digits from your verification email.')
      return
    }
    setVerifying(true)
    setError(null)
    try {
      const result = await verifyAdmin2faCode(fullCode)
      if (result.ok) {
        onVerified?.()
        return
      }
      setError(result.error ?? 'Incorrect verification code. Please try again.')
      if (result.errorCode === 'LOCKED' || result.errorCode === 'EXPIRED' || result.errorCode === 'NO_CODE') {
        setDigits(Array(OTP_DIGITS).fill(''))
        inputRefs.current[0]?.focus()
      }
    } finally {
      setVerifying(false)
    }
  }

  function handleDigitChange(index: number, raw: string) {
    const cleaned = raw.replace(/\D/g, '')
    if (!cleaned) {
      setDigits(prev => {
        const next = [...prev]
        next[index] = ''
        return next
      })
      return
    }

    if (cleaned.length > 1) {
      const chars = cleaned.slice(0, OTP_DIGITS).split('')
      setDigits(prev => {
        const next = [...prev]
        for (let i = 0; i < OTP_DIGITS; i++) {
          if (i >= index && chars[i - index] !== undefined) {
            next[i] = chars[i - index]
          }
        }
        return next
      })
      const focusIdx = Math.min(OTP_DIGITS - 1, index + chars.length)
      inputRefs.current[focusIdx]?.focus()
      return
    }

    setDigits(prev => {
      const next = [...prev]
      next[index] = cleaned
      return next
    })
    setError(null)
    if (index < OTP_DIGITS - 1) {
      inputRefs.current[index + 1]?.focus()
    }
  }

  function handleKeyDown(index: number, event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Backspace' && !digits[index] && index > 0) {
      event.preventDefault()
      setDigits(prev => {
        const next = [...prev]
        next[index - 1] = ''
        return next
      })
      inputRefs.current[index - 1]?.focus()
    } else if (event.key === 'ArrowLeft' && index > 0) {
      event.preventDefault()
      inputRefs.current[index - 1]?.focus()
    } else if (event.key === 'ArrowRight' && index < OTP_DIGITS - 1) {
      event.preventDefault()
      inputRefs.current[index + 1]?.focus()
    }
  }

  function handlePaste(event: ClipboardEvent<HTMLInputElement>) {
    const pasted = event.clipboardData.getData('text').replace(/\D/g, '').slice(0, OTP_DIGITS)
    if (!pasted) return
    event.preventDefault()
    const next = Array(OTP_DIGITS).fill('')
    for (let i = 0; i < pasted.length; i++) {
      next[i] = pasted[i]
    }
    setDigits(next)
    setError(null)
    const target = Math.min(OTP_DIGITS - 1, pasted.length - 1)
    inputRefs.current[target]?.focus()
  }

  async function handleCancel() {
    if (onCancel) {
      onCancel()
      return
    }
    await signOutUser()
  }

  const content = (
    <div className={`admin-2fa-panel${compact ? ' is-compact' : ''}`}>
      <div className="admin-2fa-badge">
        <ShieldCheck size={16} />
        <span>Two-step admin verification</span>
      </div>

      {compact ? (
        <h2 className="admin-2fa-title">Enter your email code</h2>
      ) : (
        <h1 className="admin-2fa-title">Verify it’s really you</h1>
      )}

      <p className="admin-2fa-desc">
        Before opening Zenvora Admin Studio for <strong>{maskedEmail}</strong>, enter the 6-digit security code we email to your inbox.
      </p>

      {statusMessage && !error && (
        <div className="auth-alert auth-alert-success" role="status">
          <CheckCircle2 size={17} />
          <span>{statusMessage}</span>
        </div>
      )}

      {error && (
        <div className="auth-alert auth-alert-error" role="alert">
          <AlertCircle size={17} />
          <span>{error}</span>
        </div>
      )}

      {configMissing && (
        <div className="auth-alert auth-alert-info" role="note">
          <Mail size={17} />
          <span>
            To send real email codes, add <code>RESEND_API_KEY</code> (with optional <code>EMAIL_FROM</code>) or SMTP credentials (<code>SMTP_HOST</code>, <code>SMTP_PORT</code>, <code>SMTP_USER</code>, <code>SMTP_PASS</code>) in Settings → Secrets and restart the app.
          </span>
        </div>
      )}

      <form onSubmit={handleVerify} className="admin-2fa-form" noValidate>
        <div className="otp-grid" role="group" aria-label="6-digit verification code">
          {digits.map((digit, index) => (
            <input
              key={index}
              ref={el => {
                inputRefs.current[index] = el
              }}
              type="text"
              inputMode="numeric"
              autoComplete={index === 0 ? 'one-time-code' : 'off'}
              maxLength={OTP_DIGITS}
              aria-label={`Digit ${index + 1} of ${OTP_DIGITS}`}
              className="otp-digit"
              value={digit}
              onChange={event => handleDigitChange(index, event.target.value)}
              onKeyDown={event => handleKeyDown(index, event)}
              onPaste={handlePaste}
              disabled={verifying}
            />
          ))}
        </div>

        <button
          type="submit"
          className="button button-green auth-submit-btn"
          disabled={verifying || sending || fullCode.length !== OTP_DIGITS}
        >
          {verifying ? (
            <>
              <Loader2 size={17} className="spin" /> Verifying…
            </>
          ) : (
            <>
              <ShieldCheck size={17} /> Verify & unlock Admin Studio
            </>
          )}
        </button>
      </form>

      <div className="admin-2fa-meta">
        <button
          type="button"
          className="auth-link-btn admin-2fa-resend"
          onClick={() => void sendCode()}
          disabled={sending || cooldownSec > 0}
        >
          {sending ? (
            <>
              <Loader2 size={14} className="spin" /> Sending code…
            </>
          ) : cooldownSec > 0 ? (
            <>Resend code in {cooldownSec}s</>
          ) : (
            <>
              <RefreshCw size={14} /> {codeSent ? 'Resend verification code' : 'Send verification code'}
            </>
          )}
        </button>

        <button type="button" className="admin-2fa-cancel" onClick={() => void handleCancel()}>
          <LogOut size={14} /> Cancel & sign out
        </button>
      </div>
    </div>
  )

  if (compact) return content

  return (
    <main id="main-content" className="admin-shell">
      <div className="admin-auth-card admin-2fa-card">{content}</div>
    </main>
  )
}

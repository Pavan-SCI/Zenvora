import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import {
  createUserWithEmailAndPassword,
  getRedirectResult,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile as updateFirebaseProfile,
} from 'firebase/auth'
import type { User } from 'firebase/auth'
import { doc, getDoc } from 'firebase/firestore'
import { ADMIN_EMAIL, auth, db, googleProvider } from '../lib/firebase'
import {
  logoutAdmin2faRequest,
  sendAdmin2faCodeRequest,
  verifyAdmin2faCodeRequest,
} from '../lib/admin2faClient'
import type { SendAdmin2faResult, VerifyAdmin2faResult } from '../lib/admin2faClient'
import { deleteUserProfile, ensureUserProfile, fetchUserProfile, saveUserProfile } from '../lib/firestoreService'
import { createDefaultUserProfile } from '../lib/profile'
import { isValidEmail, LIMITS } from '../lib/validation'
import type { UserProfile } from '../types'

function isAdminEmailMatch(user: User | null): boolean {
  return Boolean(user?.emailVerified && user.email?.trim().toLowerCase() === ADMIN_EMAIL.toLowerCase())
}

export type AuthModalMode = 'signin' | 'signup'

interface AuthState {
  user: User | null
  profile: UserProfile | null
  profileLoading: boolean
  profilePersisted: boolean
  profileSyncWarning: string | null
  authReady: boolean
  isAdmin: boolean
  admin2faRequired: boolean
  admin2faVerified: boolean
  authError: string | null
  authModalOpen: boolean
  authModalMode: AuthModalMode
  openAuthModal: (mode?: AuthModalMode) => void
  closeAuthModal: () => void
  clearAuthError: () => void
  signInWithGoogle: () => Promise<boolean>
  signInWithGoogleRedirect: () => Promise<void>
  signInWithEmail: (email: string, password: string) => Promise<boolean>
  signUpWithEmail: (fullName: string, email: string, password: string) => Promise<boolean>
  sendPasswordReset: (email: string) => Promise<boolean>
  resendVerificationEmail: () => Promise<void>
  requestAdmin2faCode: () => Promise<SendAdmin2faResult>
  verifyAdmin2faCode: (code: string) => Promise<VerifyAdmin2faResult>
  saveProfile: (patch: Partial<Omit<UserProfile, 'uid' | 'createdAtMs' | 'updatedAtMs'>>) => Promise<UserProfile>
  removeProfileData: () => Promise<void>
  refreshProfile: () => Promise<void>
  signOutUser: () => Promise<void>
}

const AuthContext = createContext<AuthState>({
  user: null,
  profile: null,
  profileLoading: false,
  profilePersisted: false,
  profileSyncWarning: null,
  authReady: false,
  isAdmin: false,
  admin2faRequired: false,
  admin2faVerified: false,
  authError: null,
  authModalOpen: false,
  authModalMode: 'signin',
  openAuthModal: () => {},
  closeAuthModal: () => {},
  clearAuthError: () => {},
  signInWithGoogle: async () => false,
  signInWithGoogleRedirect: async () => {},
  signInWithEmail: async () => false,
  signUpWithEmail: async () => false,
  sendPasswordReset: async () => false,
  resendVerificationEmail: async () => {},
  requestAdmin2faCode: async () => ({ ok: false, error: 'Not ready' }),
  verifyAdmin2faCode: async () => ({ ok: false, error: 'Not ready' }),
  saveProfile: async () => createDefaultUserProfile({ uid: '' }),
  removeProfileData: async () => {},
  refreshProfile: async () => {},
  signOutUser: async () => {},
})

function formatAuthError(error: unknown): string {
  const code = typeof error === 'object' && error !== null && 'code' in error ? String((error as { code?: unknown }).code) : ''
  switch (code) {
    case 'auth/network-request-failed':
      return 'Network request failed. Check your internet connection or temporarily disable ad blockers, then try again.'
    case 'auth/popup-blocked':
      return 'Sign-in popup was blocked by your browser. Allow popups for this site or try email sign-in.'
    case 'auth/popup-closed-by-user':
      return 'Sign-in window closed before finishing. Please try again.'
    case 'auth/operation-not-allowed':
      return 'Email & password sign-in is not enabled yet in Firebase Console. You can continue with Google Sign-In for now.'
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password. Please check your details and try again.'
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.'
    case 'auth/weak-password':
      return `Please choose a stronger password (at least ${LIMITS.passwordMin} characters).`
    case 'auth/invalid-email':
      return 'Please enter a valid email address.'
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment before trying again.'
    default:
      return error instanceof Error ? error.message : 'Unable to sign in right now.'
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [profileLoading, setProfileLoading] = useState(false)
  const [profilePersisted, setProfilePersisted] = useState(false)
  const [profileSyncWarning, setProfileSyncWarning] = useState<string | null>(null)
  const [authReady, setAuthReady] = useState(false)
  const [isAdmin, setIsAdmin] = useState(false)
  const [admin2faRequired, setAdmin2faRequired] = useState(false)
  const [admin2faVerified, setAdmin2faVerified] = useState(false)
  const [authError, setAuthError] = useState<string | null>(null)
  const [authModalOpen, setAuthModalOpen] = useState(false)
  const [authModalMode, setAuthModalMode] = useState<AuthModalMode>('signin')

  // Kept strictly in React memory (never persisted in localStorage/sessionStorage).
  const admin2faTokenRef = useRef<string | null>(null)
  const admin2faUidRef = useRef<string | null>(null)

  const clearAdmin2faState = useCallback(() => {
    const tokenToRevoke = admin2faTokenRef.current
    admin2faTokenRef.current = null
    admin2faUidRef.current = null
    setAdmin2faVerified(false)
    setAdmin2faRequired(false)
    if (tokenToRevoke) {
      void logoutAdmin2faRequest(tokenToRevoke)
    }
  }, [])

  const loadUserProfile = useCallback(async (currentUser: User) => {
    setProfileLoading(true)
    setProfileSyncWarning(null)
    try {
      const existing = await fetchUserProfile(currentUser.uid)
      if (existing) {
        setProfile(existing)
        setProfilePersisted(true)
        return
      }
      const created = await ensureUserProfile({
        uid: currentUser.uid,
        email: currentUser.email,
        displayName: currentUser.displayName,
        photoURL: currentUser.photoURL,
      })
      setProfile(created)
      setProfilePersisted(true)
    } catch {
      // Gracefully allow auto-fill from Google/Auth details even if Firestore rules haven't been published yet.
      setProfile(
        createDefaultUserProfile({
          uid: currentUser.uid,
          email: currentUser.email,
          displayName: currentUser.displayName,
          photoURL: currentUser.photoURL,
        })
      )
      setProfilePersisted(false)
      setProfileSyncWarning('Profile cloud sync needs the updated Firestore rules published in Firebase Console.')
    } finally {
      setProfileLoading(false)
    }
  }, [])

  useEffect(() => {
    void getRedirectResult(auth).catch(error => {
      setAuthError(formatAuthError(error))
    })

    const unsubscribe = onAuthStateChanged(auth, async currentUser => {
      setUser(currentUser)
      if (!currentUser) {
        clearAdmin2faState()
        setIsAdmin(false)
        setProfile(null)
        setProfilePersisted(false)
        setProfileSyncWarning(null)
        setProfileLoading(false)
        setAuthReady(true)
        return
      }

      if (admin2faUidRef.current && admin2faUidRef.current !== currentUser.uid) {
        clearAdmin2faState()
      }

      void loadUserProfile(currentUser)

      if (isAdminEmailMatch(currentUser)) {
        const alreadyVerifiedForUid = Boolean(admin2faTokenRef.current && admin2faUidRef.current === currentUser.uid)
        setAdmin2faVerified(alreadyVerifiedForUid)
        setAdmin2faRequired(!alreadyVerifiedForUid)
        setIsAdmin(alreadyVerifiedForUid)
        setAuthReady(true)
        return
      }

      clearAdmin2faState()

      if (!currentUser.emailVerified) {
        setIsAdmin(false)
        setAuthReady(true)
        return
      }

      try {
        const snap = await getDoc(doc(db, 'admins', currentUser.uid))
        setIsAdmin(snap.exists())
      } catch {
        setIsAdmin(false)
      } finally {
        setAuthReady(true)
      }
    })
    return unsubscribe
  }, [loadUserProfile, clearAdmin2faState])

  const openAuthModal = useCallback((mode: AuthModalMode = 'signin') => {
    setAuthError(null)
    setAuthModalMode(mode)
    setAuthModalOpen(true)
  }, [])

  const closeAuthModal = useCallback(() => {
    setAuthModalOpen(false)
    setAuthError(null)
  }, [])

  const clearAuthError = useCallback(() => {
    setAuthError(null)
  }, [])

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null)
    try {
      googleProvider.setCustomParameters({ prompt: 'select_account' })
      const credential = await signInWithPopup(auth, googleProvider)
      const needs2fa =
        isAdminEmailMatch(credential.user) &&
        !(admin2faTokenRef.current && admin2faUidRef.current === credential.user.uid)
      if (!needs2fa) {
        setAuthModalOpen(false)
      }
      return !needs2fa
    } catch (error) {
      setAuthError(formatAuthError(error))
      return false
    }
  }, [])

  const signInWithGoogleRedirect = useCallback(async () => {
    setAuthError(null)
    try {
      googleProvider.setCustomParameters({ prompt: 'select_account' })
      await signInWithRedirect(auth, googleProvider)
    } catch (error) {
      setAuthError(formatAuthError(error))
    }
  }, [])

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    setAuthError(null)
    const cleanEmail = email.trim()
    if (!isValidEmail(cleanEmail)) {
      setAuthError('Please enter a valid email address.')
      return false
    }
    if (!password) {
      setAuthError('Please enter your password.')
      return false
    }
    try {
      const credential = await signInWithEmailAndPassword(auth, cleanEmail, password)
      const needs2fa =
        isAdminEmailMatch(credential.user) &&
        !(admin2faTokenRef.current && admin2faUidRef.current === credential.user.uid)
      if (!needs2fa) {
        setAuthModalOpen(false)
      }
      return !needs2fa
    } catch (error) {
      setAuthError(formatAuthError(error))
      return false
    }
  }, [])

  const signUpWithEmail = useCallback(async (fullName: string, email: string, password: string) => {
    setAuthError(null)
    const cleanName = fullName.trim().slice(0, LIMITS.profileName)
    const cleanEmail = email.trim()
    if (!cleanName) {
      setAuthError('Please enter your full name.')
      return false
    }
    if (!isValidEmail(cleanEmail)) {
      setAuthError('Please enter a valid email address.')
      return false
    }
    if (password.length < LIMITS.passwordMin) {
      setAuthError(`Password must be at least ${LIMITS.passwordMin} characters.`)
      return false
    }
    try {
      const credential = await createUserWithEmailAndPassword(auth, cleanEmail, password)
      await updateFirebaseProfile(credential.user, { displayName: cleanName }).catch(() => {})
      await sendEmailVerification(credential.user).catch(() => {})
      try {
        const starter = createDefaultUserProfile({
          uid: credential.user.uid,
          email: cleanEmail,
          displayName: cleanName,
          photoURL: credential.user.photoURL,
        })
        const saved = await saveUserProfile(credential.user.uid, starter, false)
        setProfile(saved)
        setProfilePersisted(true)
        setProfileSyncWarning(null)
      } catch {
        setProfileSyncWarning('Profile cloud sync needs the updated Firestore rules published in Firebase Console.')
      }
      setAuthModalOpen(false)
      return true
    } catch (error) {
      setAuthError(formatAuthError(error))
      return false
    }
  }, [])

  const sendPasswordReset = useCallback(async (email: string) => {
    setAuthError(null)
    const cleanEmail = email.trim()
    if (!isValidEmail(cleanEmail)) {
      setAuthError('Please enter a valid email address.')
      return false
    }
    try {
      await sendPasswordResetEmail(auth, cleanEmail)
      return true
    } catch (error) {
      setAuthError(formatAuthError(error))
      return false
    }
  }, [])

  const resendVerificationEmail = useCallback(async () => {
    if (!auth.currentUser) return
    await sendEmailVerification(auth.currentUser)
  }, [])

  const requestAdmin2faCode = useCallback(async (): Promise<SendAdmin2faResult> => {
    const currentUser = auth.currentUser
    if (!currentUser || !isAdminEmailMatch(currentUser)) {
      return { ok: false, errorCode: 'FORBIDDEN', error: 'Sign in with the verified admin account first.' }
    }
    try {
      const idToken = await currentUser.getIdToken()
      return await sendAdmin2faCodeRequest(idToken)
    } catch {
      return { ok: false, errorCode: 'NETWORK_ERROR', error: 'Network error while requesting verification code. Please try again.' }
    }
  }, [])

  const verifyAdmin2faCode = useCallback(async (code: string): Promise<VerifyAdmin2faResult> => {
    const currentUser = auth.currentUser
    if (!currentUser || !isAdminEmailMatch(currentUser)) {
      return { ok: false, errorCode: 'FORBIDDEN', error: 'Sign in with the verified admin account first.' }
    }
    try {
      const idToken = await currentUser.getIdToken()
      const result = await verifyAdmin2faCodeRequest(idToken, code)
      if (result.ok && result.sessionToken) {
        admin2faTokenRef.current = result.sessionToken
        admin2faUidRef.current = currentUser.uid
        setAdmin2faVerified(true)
        setAdmin2faRequired(false)
        setIsAdmin(true)
      }
      return result
    } catch {
      return { ok: false, errorCode: 'NETWORK_ERROR', error: 'Network error while verifying code. Please try again.' }
    }
  }, [])

  const saveProfile = useCallback(
    async (patch: Partial<Omit<UserProfile, 'uid' | 'createdAtMs' | 'updatedAtMs'>>) => {
      const currentUser = auth.currentUser
      if (!currentUser) throw new Error('Please sign in first to save your profile.')
      const base =
        profile ??
        createDefaultUserProfile({
          uid: currentUser.uid,
          email: currentUser.email,
          displayName: currentUser.displayName,
          photoURL: currentUser.photoURL,
        })
      const next = {
        ...base,
        ...patch,
        email: (patch.email ?? base.email ?? currentUser.email ?? '').trim(),
      }
      const saved = await saveUserProfile(currentUser.uid, next, profilePersisted)
      setProfile(saved)
      setProfilePersisted(true)
      setProfileSyncWarning(null)
      if (saved.fullName && saved.fullName !== currentUser.displayName) {
        void updateFirebaseProfile(currentUser, { displayName: saved.fullName }).catch(() => {})
      }
      return saved
    },
    [profile, profilePersisted]
  )

  const removeProfileData = useCallback(async () => {
    const currentUser = auth.currentUser
    if (!currentUser) return
    if (profilePersisted) {
      await deleteUserProfile(currentUser.uid)
    }
    clearAdmin2faState()
    await signOut(auth)
  }, [profilePersisted, clearAdmin2faState])

  const refreshProfile = useCallback(async () => {
    const currentUser = auth.currentUser
    if (!currentUser) return
    await loadUserProfile(currentUser)
  }, [loadUserProfile])

  const signOutUser = useCallback(async () => {
    setAuthError(null)
    clearAdmin2faState()
    await signOut(auth)
  }, [clearAdmin2faState])

  const value = useMemo<AuthState>(
    () => ({
      user,
      profile,
      profileLoading,
      profilePersisted,
      profileSyncWarning,
      authReady,
      isAdmin,
      admin2faRequired,
      admin2faVerified,
      authError,
      authModalOpen,
      authModalMode,
      openAuthModal,
      closeAuthModal,
      clearAuthError,
      signInWithGoogle,
      signInWithGoogleRedirect,
      signInWithEmail,
      signUpWithEmail,
      sendPasswordReset,
      resendVerificationEmail,
      requestAdmin2faCode,
      verifyAdmin2faCode,
      saveProfile,
      removeProfileData,
      refreshProfile,
      signOutUser,
    }),
    [
      user,
      profile,
      profileLoading,
      profilePersisted,
      profileSyncWarning,
      authReady,
      isAdmin,
      admin2faRequired,
      admin2faVerified,
      authError,
      authModalOpen,
      authModalMode,
      openAuthModal,
      closeAuthModal,
      clearAuthError,
      signInWithGoogle,
      signInWithGoogleRedirect,
      signInWithEmail,
      signUpWithEmail,
      sendPasswordReset,
      resendVerificationEmail,
      requestAdmin2faCode,
      verifyAdmin2faCode,
      saveProfile,
      removeProfileData,
      refreshProfile,
      signOutUser,
    ]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  return useContext(AuthContext)
}

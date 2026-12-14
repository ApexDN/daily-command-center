import { getRedirectResult, onAuthStateChanged, signInWithPopup, signInWithRedirect, signOut } from 'firebase/auth'
import type { User } from 'firebase/auth'
import { useEffect, useState } from 'react'
import { auth, firebaseConfigured, googleProvider } from '../lib/firebase'

export function useAuthUser(): { user: User | null; ready: boolean } {
  const [user, setUser] = useState<User | null>(null)
  const [ready, setReady] = useState(!firebaseConfigured || !auth)

  useEffect(() => {
    if (!auth) {
      setReady(true)
      return
    }
    // Complete a redirect sign-in (Safari fallback when popups are blocked).
    // Without this the redirect result is dropped and the user comes back
    // signed out / still locked. onAuthStateChanged fires once it lands.
    void getRedirectResult(auth).catch((error) => {
      console.warn('[auth] redirect result error', error)
    })
    return onAuthStateChanged(
      auth,
      (next) => {
        setUser(next)
        setReady(true)
      },
      (error) => {
        console.warn('[auth] state error', error)
        setReady(true)
      },
    )
  }, [])

  return { user, ready }
}

/**
 * Returns true when sign-in completed in this page (popup). Returns false
 * when the popup path was unavailable and the browser is redirecting to
 * Google instead — callers must not treat that as signed in yet.
 */
export async function signInWithGoogle(): Promise<boolean> {
  if (!auth) throw new Error('Firebase is not configured on this build.')
  try {
    await signInWithPopup(auth, googleProvider)
    return true
  } catch (error) {
    const code = (error as { code?: string }).code
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment' ||
      code === 'auth/cancelled-popup-request'
    ) {
      await signInWithRedirect(auth, googleProvider)
      return false
    }
    throw error
  }
}

export function signOutUser(): Promise<void> {
  if (!auth) return Promise.resolve()
  return signOut(auth)
}

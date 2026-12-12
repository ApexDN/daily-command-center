import { onAuthStateChanged, signInWithPopup, signInWithRedirect, signOut } from 'firebase/auth'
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

export async function signInWithGoogle(): Promise<void> {
  if (!auth) throw new Error('Firebase is not configured on this build.')
  try {
    await signInWithPopup(auth, googleProvider)
  } catch (error) {
    const code = (error as { code?: string }).code
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment' ||
      code === 'auth/cancelled-popup-request'
    ) {
      await signInWithRedirect(auth, googleProvider)
      return
    }
    throw error
  }
}

export function signOutUser(): Promise<void> {
  if (!auth) return Promise.resolve()
  return signOut(auth)
}

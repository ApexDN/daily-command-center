import {
  collection,
  doc,
  onSnapshot,
  type Unsubscribe,
} from 'firebase/firestore'
import { db } from './firebase'
import { defaultSettings } from './settings'
import { setActiveUid } from './sync'
import type { ChatMessage, Settings } from './types'
import { useStore } from '../store/store'
import type { CollectionKey } from '../store/store'

const COLLECTIONS: CollectionKey[] = [
  'blocks',
  'todos',
  'mealTemplates',
  'mealLogs',
  'workoutTemplates',
  'workoutLogs',
  'weights',
  'chat',
]

let unsubs: Unsubscribe[] = []

/**
 * Subscribes every collection under `users/{uid}` and mirrors snapshots into
 * the zustand store. Returns a cleanup that detaches all listeners.
 */
export function connectCloud(uid: string, email: string | null): () => void {
  disconnectCloud()
  if (!db) return () => undefined
  setActiveUid(uid)

  for (const name of COLLECTIONS) {
    unsubs.push(
      onSnapshot(
        collection(db, 'users', uid, name),
        (snapshot) => {
          const rows = snapshot.docs.map((entry) => ({
            ...entry.data(),
            id: entry.id,
          }))
          if (name === 'chat') {
            rows.sort((a, b) =>
              String((a as ChatMessage).createdAt).localeCompare(
                String((b as ChatMessage).createdAt),
              ),
            )
          }
          useStore.getState().replaceCollection(name, rows)
        },
        (error) => {
          console.warn(`[cloud] subscription ${name} failed`, error)
        },
      ),
    )
  }

  const settingsRef = doc(db, 'users', uid, 'settings', 'main')
  unsubs.push(
    onSnapshot(
      settingsRef,
      (snapshot) => {
        if (snapshot.exists()) {
          const settings: Settings = {
            ...defaultSettings(email ?? ''),
            ...(snapshot.data() as Partial<Settings>),
          }
          if (!settings.reminderEmail && email) {
            settings.reminderEmail = email
          }
          useStore.getState().replaceSettings(settings)
        } else {
          const settings = defaultSettings(email ?? '')
          useStore.getState().replaceSettings(settings)
          useStore.getState().setSettings(settings)
        }
      },
      (error) => {
        console.warn('[cloud] settings subscription failed', error)
      },
    ),
  )

  return disconnectCloud
}

export function disconnectCloud(): void {
  for (const unsubscribe of unsubs) unsubscribe()
  unsubs = []
  setActiveUid(null)
}

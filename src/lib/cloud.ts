import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  setDoc,
  type Unsubscribe,
} from 'firebase/firestore'
import { db } from './firebase'
import { defaultSettings } from './settings'
import { sanitizePayload, setActiveUid } from './sync'
import type { ChatMessage, Settings } from './types'
import { useStore, withHistoryGuard } from '../store/store'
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
  'notes',
  'leads',
  'leadCalls',
]

let unsubs: Unsubscribe[] = []

/**
 * Which account the persisted local store belongs to. `null` means the data
 * was created in local mode and has never been uploaded — on first sign-in
 * it is merged into the cloud (missing docs only) instead of being wiped.
 */
export const OWNER_KEY = 'dcc-owner-uid'

export function storedOwner(): string | null {
  try {
    return localStorage.getItem(OWNER_KEY)
  } catch {
    return null
  }
}

export function setStoredOwner(uid: string | null): void {
  try {
    if (uid) localStorage.setItem(OWNER_KEY, uid)
    else localStorage.removeItem(OWNER_KEY)
  } catch {
    // storage unavailable; cloud sync still works without ownership tracking
  }
}

/**
 * Uploads local documents that do not exist in the cloud yet. Cloud copies
 * win on id collisions, so a stale local cache can never overwrite or
 * resurrect server data — it only rescues never-synced local entries.
 */
export async function uploadLocalMissing(
  uid: string,
  email: string | null,
): Promise<void> {
  if (!db) return
  setActiveUid(uid)
  const state = useStore.getState()
  const localByCollection: Record<string, unknown[]> = {
    blocks: state.blocks,
    todos: state.todos,
    mealTemplates: state.mealTemplates,
    mealLogs: state.mealLogs,
    workoutTemplates: state.workoutTemplates,
    workoutLogs: state.workoutLogs,
    weights: state.weights,
    chat: state.chat,
    notes: state.notes,
    leads: state.leads,
    leadCalls: state.leadCalls,
  }

  for (const name of COLLECTIONS) {
    const cloudSnap = await getDocs(collection(db, 'users', uid, name))
    const cloudIds = new Set(cloudSnap.docs.map((entry) => entry.id))
    for (const row of localByCollection[name] ?? []) {
      const record = row as { id?: string; date?: string }
      const rowId = record.id ?? record.date
      if (rowId && !cloudIds.has(rowId)) {
        await setDoc(
          doc(db, 'users', uid, name, rowId),
          sanitizePayload(row) as Record<string, unknown>,
        )
      }
    }
  }

  const settingsRef = doc(db, 'users', uid, 'settings', 'main')
  const cloudSettings = await getDoc(settingsRef)
  if (!cloudSettings.exists()) {
    const settings: Settings = {
      ...state.settings,
      reminderEmail: state.settings.reminderEmail || email || '',
    }
    await setDoc(
      settingsRef,
      sanitizePayload(settings) as unknown as Record<string, unknown>,
    )
  }
}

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
          withHistoryGuard(() => {
            useStore.getState().replaceCollection(name, rows)
          })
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
          withHistoryGuard(() => {
            useStore.getState().replaceSettings(settings)
          })
        } else {
          const settings = defaultSettings(email ?? '')
          withHistoryGuard(() => {
            useStore.getState().replaceSettings(settings)
            useStore.getState().setSettings(settings)
          })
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

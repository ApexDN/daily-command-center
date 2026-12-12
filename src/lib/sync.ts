import { deleteDoc, doc, setDoc } from 'firebase/firestore'
import { db } from './firebase'

/**
 * Bridge between the zustand store and Firestore. The store stays free of
 * firebase imports, so it can run in local-only mode with no configuration.
 * Firestore's persistent local cache queues writes offline and retries them;
 * this layer additionally strips `undefined` fields (Firestore rejects them,
 * which previously made plain calendar blocks silently fail to save) and
 * surfaces failures to the UI instead of only the console.
 */

let activeUid: string | null = null
let errorListener: ((message: string | null) => void) | null = null

export function setSyncErrorListener(
  listener: (message: string | null) => void,
): void {
  errorListener = listener
}

export function setActiveUid(uid: string | null): void {
  activeUid = uid
}

export function getActiveUid(): string | null {
  return activeUid
}

export function sanitizePayload<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((entry) => sanitizePayload(entry)) as T
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [key, entry] of Object.entries(value)) {
      if (entry !== undefined) {
        out[key] = sanitizePayload(entry)
      }
    }
    return out as T
  }
  return value
}

function userDoc(collectionName: string, id: string) {
  if (!activeUid || !db) return null
  return doc(db, 'users', activeUid, collectionName, id)
}

export function cloudWrite(
  collectionName: string,
  id: string,
  data: object,
): void {
  const ref = userDoc(collectionName, id)
  if (!ref) return
  void setDoc(ref, sanitizePayload(data))
    .then(() => errorListener?.(null))
    .catch((error) => {
      console.warn(`[cloud] write ${collectionName}/${id} failed`, error)
      errorListener?.(
        `Could not save to cloud (${collectionName}). Will retry when you are back online.`,
      )
    })
}

export function cloudDelete(collectionName: string, id: string): void {
  const ref = userDoc(collectionName, id)
  if (!ref) return
  void deleteDoc(ref)
    .then(() => errorListener?.(null))
    .catch((error) => {
      console.warn(`[cloud] delete ${collectionName}/${id} failed`, error)
      errorListener?.(
        `Could not delete in cloud (${collectionName}). Will retry when you are back online.`,
      )
    })
}

/** Deterministic document ids keep two devices from creating duplicates. */
export const logId = (templateId: string, date: string): string =>
  `${templateId}_${date}`

export const routineBlockId = (
  kind: 'gym' | 'meal',
  templateId: string,
  date: string,
): string => `${kind}_${templateId}_${date}`

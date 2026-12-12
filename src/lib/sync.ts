import { deleteDoc, doc, setDoc } from 'firebase/firestore'
import { db } from './firebase'

/**
 * Tiny bridge between the zustand store and Firestore. The store stays free of
 * firebase imports, so it can run in local-only mode with no configuration.
 * Writes are fire-and-forget: the SDK queues them offline and retries.
 */

let activeUid: string | null = null

export function setActiveUid(uid: string | null): void {
  activeUid = uid
}

export function getActiveUid(): string | null {
  return activeUid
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
  void setDoc(ref, data).catch((error) => {
    console.warn(`[cloud] write ${collectionName}/${id} failed`, error)
  })
}

export function cloudDelete(collectionName: string, id: string): void {
  const ref = userDoc(collectionName, id)
  if (!ref) return
  void deleteDoc(ref).catch((error) => {
    console.warn(`[cloud] delete ${collectionName}/${id} failed`, error)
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

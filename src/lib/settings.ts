import type { Settings } from './types'

export function defaultSettings(email = ''): Settings {
  return {
    reminderEmail: email,
    remindersEnabled: false,
    leadMinutes: [10, 0],
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    deletedRoutineKeys: [],
  }
}

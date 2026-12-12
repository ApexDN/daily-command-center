import { useState } from 'react'

const KEY = 'dcc-local-mode'

export function useLocalMode(): {
  local: boolean
  enable: () => void
  disable: () => void
} {
  const [local, setLocal] = useState(() => {
    try {
      return localStorage.getItem(KEY) === '1'
    } catch {
      return false
    }
  })

  const enable = () => {
    try {
      localStorage.setItem(KEY, '1')
    } catch {
      /* storage can be blocked */
    }
    setLocal(true)
  }

  const disable = () => {
    try {
      localStorage.removeItem(KEY)
    } catch {
      /* storage can be blocked */
    }
    setLocal(false)
  }

  return { local, enable, disable }
}

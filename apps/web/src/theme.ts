import { useCallback, useState } from 'react'

export type Theme = 'dark' | 'light'
const KEY = 'fudd-theme'

export function currentTheme(): Theme {
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'
}

export function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>(currentTheme)
  const toggle = useCallback(() => {
    const next: Theme = currentTheme() === 'dark' ? 'light' : 'dark'
    document.documentElement.dataset.theme = next
    try {
      localStorage.setItem(KEY, next)
    } catch {
      // Storage blocked: the theme still switches for this visit.
    }
    setTheme(next)
  }, [])
  return [theme, toggle]
}

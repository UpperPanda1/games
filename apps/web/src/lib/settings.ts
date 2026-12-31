import { useSyncExternalStore } from 'react'

export const THEMES = ['dark', 'light', 'auto'] as const

export interface Settings {
  theme: (typeof THEMES)[number]
  hard: boolean
}

const KEY = 'settings'
const DEFAULTS: Settings = { theme: 'dark', hard: false }

function load(): Settings {
  try {
    const saved: { theme?: unknown; hard?: unknown } = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return {
      theme: THEMES.find((theme) => theme === saved.theme) ?? DEFAULTS.theme,
      hard: saved.hard === true,
    }
  } catch {
    return DEFAULTS
  }
}

let settings = load()
const listeners = new Set<() => void>()

/** The colors follow `color-scheme`, which the page sets from this attribute. */
export function applyTheme() {
  document.documentElement.dataset.theme = settings.theme
}

export function changeSettings(change: Partial<Settings>) {
  settings = { ...settings, ...change }
  applyTheme()
  try {
    localStorage.setItem(KEY, JSON.stringify(settings))
  } catch {
    // Storage is blocked, so the choice lasts until the page closes.
  }
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useSettings(): Settings {
  return useSyncExternalStore(subscribe, () => settings)
}

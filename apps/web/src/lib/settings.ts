import { useSyncExternalStore } from 'react'

/** Every choice with its values. The first value is the default. */
export const OPTIONS = {
  theme: ['dark', 'light', 'auto'],
  /** The colors of right and wrong place, and of everything that is solved. */
  palette: ['green', 'blue'],
  /** A letter in the wrong place. Was `tiles`, saved as an outline for people who never chose it. */
  near: ['solid', 'outline'],
  contrast: ['normal', 'high'],
  keyboard: ['normal', 'large'],
  hard: ['off', 'on'],
  /** Of the board and the keyboard on a desktop, in percent. See ui/zoom.tsx. */
  zoom: ['100', '110', '125', '150', '175', '200'],
} as const

type Option = keyof typeof OPTIONS
export type Settings = { [K in Option]: (typeof OPTIONS)[K][number] }

const KEY = 'settings'

function load(): Settings {
  let saved: Record<string, unknown> = {}
  try {
    saved = Object(JSON.parse(localStorage.getItem(KEY) ?? '{}'))
  } catch {
    // Damaged or blocked, so the defaults hold.
  }
  const pick = <K extends Option>(option: K): Settings[K] => {
    const values: readonly string[] = OPTIONS[option]
    const value = values.find((known) => known === saved[option]) ?? OPTIONS[option][0]
    return value as Settings[K]
  }
  return {
    theme: pick('theme'),
    palette: pick('palette'),
    near: pick('near'),
    contrast: pick('contrast'),
    keyboard: pick('keyboard'),
    hard: pick('hard'),
    zoom: pick('zoom'),
  }
}

let settings = load()
const listeners = new Set<() => void>()

/** Puts the choices about looks on the page, where theme.css reads them. */
export function applySettings() {
  const { theme, palette, near, contrast, keyboard } = settings
  Object.assign(document.documentElement.dataset, { theme, palette, near, contrast, keyboard })
}

export function changeSettings(change: Partial<Settings>) {
  // Starts from the saved ones, because another tab may have changed some.
  settings = { ...load(), ...change }
  applySettings()
  try {
    localStorage.setItem(KEY, JSON.stringify(settings))
  } catch {
    // Storage is blocked, so the choice lasts until the page closes.
  }
  for (const listener of listeners) listener()
}

window.addEventListener('storage', ({ key }) => {
  if (key !== KEY && key !== null) return
  settings = load()
  applySettings()
  for (const listener of listeners) listener()
})

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useSettings(): Settings {
  return useSyncExternalStore(subscribe, () => settings)
}

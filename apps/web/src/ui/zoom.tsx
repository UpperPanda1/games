import { useLayoutEffect, useSyncExternalStore } from 'react'
import { changeSettings, OPTIONS, useSettings } from '../lib/settings.ts'
import { keepFocus } from './keyboard.tsx'
import styles from './zoom.module.css'

const STEPS = OPTIONS.zoom.map(Number)

/** Phones and tablets have their own way to zoom, and no room to spare. */
const DESKTOP = '(hover: hover) and (pointer: fine) and (min-width: 1024px)'

/**
 * The largest step at which the whole game still fits, in percent. The sizes are those of the
 * puzzle screen: 187 px around the game, and a board of 6 tiles of 72 px with their gaps.
 */
export function largestZoom(width: number, height: number): number {
  const fits = (zoom: number) => {
    const keys = 3 * Math.min(0.08 * height, 0.72 * zoom)
    // In a room, 260 px beside the keyboard are for the other players.
    return 187 + 6 * (0.72 * zoom + 5) + keys <= height && 6 * zoom + 260 <= width
  }
  return STEPS.findLast(fits) ?? 100
}

const room = () =>
  window.matchMedia(DESKTOP).matches ? largestZoom(window.innerWidth, window.innerHeight) : 100

function onResize(listener: () => void) {
  window.addEventListener('resize', listener)
  return () => window.removeEventListener('resize', listener)
}

/** Makes the board and the keyboard larger, and nothing else. theme.css reads `--zoom`. */
export function Zoom() {
  const largest = useSyncExternalStore(onResize, room)
  // A smaller window only holds the choice back, so it returns with the space.
  const now = Math.min(Number(useSettings().zoom), largest)
  useLayoutEffect(() => {
    const { style } = document.documentElement
    style.setProperty('--zoom', String(now / 100))
    return () => void style.removeProperty('--zoom')
  }, [now])

  if (largest === 100) return null
  const at = STEPS.indexOf(now)
  const to = (step: number) => {
    const zoom = OPTIONS.zoom[at + step]
    if (zoom) changeSettings({ zoom })
  }
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset is for form fields, which these are not
    <div className={styles.zoom} role="group" aria-label="Zoom">
      <button
        type="button"
        aria-label="Zoom out"
        disabled={now === 100}
        onPointerDown={keepFocus}
        onClick={() => to(-1)}
      >
        <Sign />
      </button>
      <span role="status">{now}%</span>
      <button
        type="button"
        aria-label="Zoom in"
        disabled={now === largest}
        onPointerDown={keepFocus}
        onClick={() => to(1)}
      >
        <Sign plus />
      </button>
    </div>
  )
}

function Sign({ plus = false }: { plus?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d={plus ? 'M5 12h14M12 5v14' : 'M5 12h14'} />
    </svg>
  )
}

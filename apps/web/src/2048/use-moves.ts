import type { Direction } from '@games/core'
import { type PointerEvent, useEffect, useEffectEvent, useRef } from 'react'

const KEYS: Readonly<Record<string, Direction>> = {
  ArrowUp: 'u',
  ArrowRight: 'r',
  ArrowDown: 'd',
  ArrowLeft: 'l',
  w: 'u',
  d: 'r',
  s: 'd',
  a: 'l',
}

/** How far a finger goes before it counts as a swipe, in pixels. */
const FAR_ENOUGH = 24

/** Moves by key and by swipe. Returns what the area to swipe on has to listen to. */
export function useMoves(move: (direction: Direction) => void) {
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return
    const direction = KEYS[event.key.length === 1 ? event.key.toLowerCase() : event.key]
    const target = event.target instanceof Element ? event.target : null
    if (!direction || target?.closest('input, select, textarea, [data-own-keys]')) return
    if (document.querySelector('dialog[open]')) return
    // The arrows would scroll a page that is higher than the window.
    event.preventDefault()
    move(direction)
  })

  useEffect(() => {
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const start = useRef<{ x: number; y: number } | null>(null)
  /** Moves once for each touch, as soon as the finger has gone far enough. */
  const swipe = ({ clientX, clientY }: PointerEvent) => {
    if (!start.current) return
    const x = clientX - start.current.x
    const y = clientY - start.current.y
    if (Math.max(Math.abs(x), Math.abs(y)) < FAR_ENOUGH) return
    start.current = null
    if (Math.abs(x) > Math.abs(y)) move(x > 0 ? 'r' : 'l')
    else move(y > 0 ? 'd' : 'u')
  }

  return {
    onPointerDown({ isPrimary, button, clientX, clientY, target }: PointerEvent) {
      // A second finger means that someone enlarges the page.
      const swipes = isPrimary && button === 0 && !(target as Element).closest('button, a')
      start.current = swipes ? { x: clientX, y: clientY } : null
    },
    /** Acts on the way, not at the end, so that the tiles answer at once. */
    onPointerMove(event: PointerEvent) {
      if (!event.isPrimary) return
      // A mouse that was let go outside the window comes back with no button pressed.
      if (event.buttons === 0) start.current = null
      swipe(event)
    },
    /** A quick flick can be over before the browser has told of any way. */
    onPointerUp(event: PointerEvent) {
      if (event.isPrimary) swipe(event)
      start.current = null
    },
    onPointerCancel() {
      start.current = null
    },
  }
}

import { WORD_LENGTH } from '@games/core'
import { useEffect, useEffectEvent, useState } from 'react'
import type { Key } from './keyboard.tsx'

/** Five tiles of 220 ms, each starting 90 ms after the one before. */
const REVEAL_MS = 220 + 4 * 90

interface Options {
  /** Guesses already on the board. */
  count: number
  open: boolean
  /** Plays the word. Returns a message to show if it is refused, or null if it was sent. */
  submit(word: string): string | null
}

/** Typing, sending and revealing one guess at a time, by touch or by a real keyboard. */
export function useGuessEntry({ count, open, submit }: Options) {
  const [typed, setTyped] = useState('')
  const [notice, setNotice] = useState('')
  const [refusals, setRefusals] = useState(0)
  const [shown, setShown] = useState(count)
  const [lastCount, setLastCount] = useState(count)

  // The board grew, so the typed letters have moved into it.
  if (count !== lastCount) {
    setLastCount(count)
    setTyped('')
    setNotice('')
    // A board that jumped by more than one, or got shorter, was replaced and needs no show.
    if (count !== lastCount + 1) setShown(count)
  }

  useEffect(() => {
    if (shown === count) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const timer = setTimeout(() => setShown(count), still ? 0 : REVEAL_MS)
    return () => clearTimeout(timer)
  }, [shown, count])

  const refuse = (message: string) => {
    setNotice(message)
    setRefusals((n) => n + 1)
  }

  const press = (key: Key) => {
    if (!open) return
    if (key === 'enter') {
      const message = submit(typed)
      if (message !== null) refuse(message)
      return
    }
    setNotice('')
    setTyped((now) =>
      key === 'delete' ? now.slice(0, -1) : (now + key.letter).slice(0, WORD_LENGTH),
    )
  }

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return
    const target = event.target instanceof Element ? event.target : null
    if (target?.closest('input, select, textarea')) return
    if (event.key === 'Backspace') press('delete')
    else if (/^[a-z]$/i.test(event.key)) press({ letter: event.key.toLowerCase() })
    // Enter on a focused button or link belongs to that button or link.
    else if (event.key === 'Enter' && !event.repeat && !target?.closest('button, a')) press('enter')
  })

  useEffect(() => {
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  return {
    typed,
    notice,
    refusals,
    press,
    refuse,
    /** How many guesses have finished turning over. */
    shown,
    revealing: shown < count ? count - 1 : null,
  }
}

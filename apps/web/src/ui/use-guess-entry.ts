import { MAX_GUESSES, WORD_LENGTH } from '@games/core'
import { useEffect, useEffectEvent, useState } from 'react'
import type { Key } from './keyboard.tsx'

/** Five tiles of 400 ms, each starting 200 ms after the one before, as in board.module.css. */
const REVEAL_MS = 400 + 4 * 200

interface Options {
  /** Guesses already on the board. */
  count: number
  open: boolean
  /** The connection is gone, so a guess on its way may never arrive. */
  lost?: boolean
  /** Plays the word. Returns a message to show if it is refused, or null if it was sent. */
  submit(word: string): string | null
}

/** Typing, sending and revealing one guess at a time, by touch or by a real keyboard. */
export function useGuessEntry({ count, open, lost = false, submit }: Options) {
  const [typed, setTyped] = useState('')
  /** Sent, but not on the board yet. Solo games never wait, a live room takes a moment. */
  const [sent, setSent] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const [refusals, setRefusals] = useState(0)
  const [shown, setShown] = useState(count)
  const [lastCount, setLastCount] = useState(count)

  // The board grew, so the sent word has moved into it.
  if (count !== lastCount) {
    setLastCount(count)
    if (sent === null) setTyped('')
    setSent(null)
    setNotice('')
    setRefusals(0)
    // One more guess turns over, and a row that was still turning is done at once. A board that
    // jumped by more than one, or got shorter, was replaced and needs no show.
    setShown(count === lastCount + 1 ? lastCount : count)
  }

  const giveBack = () => {
    if (sent === null) return
    setTyped(sent)
    setSent(null)
  }
  if (lost) giveBack()

  useEffect(() => {
    if (shown === count) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const timer = setTimeout(() => setShown(count), still ? 0 : REVEAL_MS)
    return () => clearTimeout(timer)
  }, [shown, count])

  const refuse = (message: string) => {
    giveBack()
    setNotice(message)
    setRefusals((n) => n + 1)
  }

  const press = (key: Key | 'clear') => {
    if (!open) return
    if (key === 'enter') {
      if (sent !== null) return
      const message = submit(typed)
      if (message !== null) return refuse(message)
      setSent(typed)
      setTyped('')
      return
    }
    if (sent !== null && count + 1 >= MAX_GUESSES) return
    setNotice('')
    setTyped((now) => {
      if (key === 'clear') return ''
      return key === 'delete' ? now.slice(0, -1) : (now + key.letter).slice(0, WORD_LENGTH)
    })
  }

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    const held = event.ctrlKey || event.metaKey
    if (event.altKey || event.isComposing || (held && event.key !== 'Backspace')) return
    const target = event.target instanceof Element ? event.target : null
    if (target?.closest('input, select, textarea, dialog')) return
    if (event.key === 'Backspace') press(held ? 'clear' : 'delete')
    else if (/^[a-z]$/i.test(event.key)) press({ letter: event.key.toLowerCase() })
    // Enter on a focused button or link belongs to that button or link.
    else if (event.key === 'Enter' && !event.repeat && !target?.closest('button, a')) press('enter')
  })

  useEffect(() => {
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  return {
    /** The rows below the board: a word on its way, then the letters typed so far. */
    typed: sent === null ? [typed] : [sent, typed],
    notice,
    refusals,
    press,
    refuse,
    /** How many guesses have finished turning over. */
    shown,
    revealing: shown < count ? count - 1 : null,
  }
}

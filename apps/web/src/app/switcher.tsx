import { useEffect, useId, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { keepFocus } from '../ui/keyboard.tsx'
import { GAMES, switchTo, useGame } from './games.ts'
import styles from './switcher.module.css'

/** The name of the game at the top left, and the way to the other one. */
export function Switcher() {
  const { pathname } = useLocation()
  const { game, at } = useGame()
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const id = useId()

  useEffect(() => {
    if (!open) return
    const onKeyDown = ({ key }: KeyboardEvent) => {
      if (key !== 'Escape') return
      setOpen(false)
      if (box.current?.contains(document.activeElement)) button.current?.focus()
    }
    // Safari gives a clicked button no focus, so both have to be listened to.
    const onElsewhere = ({ target }: Event) => {
      if (target instanceof Node && !box.current?.contains(target)) setOpen(false)
    }
    document.addEventListener('pointerdown', onElsewhere)
    document.addEventListener('focusin', onElsewhere)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onElsewhere)
      document.removeEventListener('focusin', onElsewhere)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  return (
    <div ref={box} className={styles.switcher} data-own-keys={open || undefined}>
      <button
        ref={button}
        type="button"
        className={styles.name}
        aria-label={`${game.name}, switch game`}
        aria-expanded={open}
        aria-controls={id}
        // Or the next Enter in a word puzzle would open it again.
        onPointerDown={keepFocus}
        onClick={() => setOpen(!open)}
      >
        {game.name}
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      <ul id={id} className={styles.games} hidden={!open}>
        {GAMES.map((other) => (
          <li key={other.name}>
            <Link
              to={other === game ? at('/') : switchTo(other, pathname)}
              aria-current={other === game || undefined}
              onClick={() => setOpen(false)}
            >
              {other.name}
            </Link>
          </li>
        ))}
        <li>
          <Link to="/">All games</Link>
        </li>
      </ul>
    </div>
  )
}

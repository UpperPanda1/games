import { dayOf, findPuzzles } from '@games/core'
import { type FormEvent, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { GameLink } from '../app/game-link.tsx'
import { at, WORDS } from '../app/games.ts'
import { longDate, today } from '../lib/dates.ts'
import controls from '../ui/controls.module.css'
import styles from './archive.module.css'

/** Opens a puzzle by number or date. Slash moves here from anywhere on the page. */
export function Jump({ count }: { count: number }) {
  const [found, setFound] = useState<number[] | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const navigate = useNavigate()

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const typing = event.target instanceof Element && event.target.closest('input, select')
      if (event.key !== '/' || typing || event.ctrlKey || event.metaKey) return
      event.preventDefault()
      input.current?.focus()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const results = findPuzzles(input.current?.value ?? '', { count, today: today() })
    const [only, second] = results
    if (only !== undefined && second === undefined) navigate(at(WORDS, `/play/past/${only}`))
    else setFound(results)
  }

  return (
    <>
      <form className={styles.jump} onSubmit={submit}>
        <input
          ref={input}
          className={controls.input}
          aria-label="Puzzle number or date"
          placeholder="1062 or 16 May 2024"
          autoComplete="off"
          enterKeyHint="go"
          onChange={() => setFound(null)}
        />
        <button type="submit" className={controls.button}>
          Open
        </button>
      </form>
      <p className={styles.found} aria-live="polite">
        {found?.length === 0 && 'No puzzle matches that. Try a number or a date like 2024-05-16.'}
        {found && found.length > 1 && 'Which one? '}
        {found?.map((no) => (
          <GameLink key={no} className={controls.button} to={`/play/past/${no}`}>
            {longDate(dayOf(no))}
          </GameLink>
        ))}
      </p>
    </>
  )
}

import type { Mark } from '@games/core'
import type { PointerEvent } from 'react'
import { MARK_WORDS } from './board.tsx'
import styles from './keyboard.module.css'

export type Key = { letter: string } | 'enter' | 'delete'

const ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'].map((row) => row.split(''))

/** Keeps the focus where it was. Otherwise the next real Enter would press this key again. */
export const keepFocus = (event: PointerEvent) => event.preventDefault()

interface Props {
  marks: ReadonlyMap<string, Mark>
  onKey(key: Key): void
}

export function Keyboard({ marks, onKey }: Props) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset is for form fields, which these are not
    <div className={styles.keyboard} role="group" aria-label="Keyboard">
      {ROWS.map((letters, row) => (
        <div key={letters[0]} className={styles.row}>
          {row === 2 && (
            <button
              type="button"
              className={styles.wide}
              onPointerDown={keepFocus}
              onClick={() => onKey('enter')}
            >
              Enter
            </button>
          )}
          {letters.map((letter) => {
            const mark = marks.get(letter)
            return (
              <button
                key={letter}
                type="button"
                className={mark ? `${styles.key} ${styles[mark]}` : styles.key}
                aria-label={mark ? `${letter}, ${MARK_WORDS[mark]}` : letter}
                onPointerDown={keepFocus}
                onClick={() => onKey({ letter })}
              >
                {letter}
              </button>
            )
          })}
          {row === 2 && (
            <button
              type="button"
              className={styles.wide}
              aria-label="Delete"
              onPointerDown={keepFocus}
              onClick={() => onKey('delete')}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <path d="M9 5h11v14H9l-6-7zM12 9l5 6M17 9l-5 6" />
              </svg>
            </button>
          )}
        </div>
      ))}
    </div>
  )
}

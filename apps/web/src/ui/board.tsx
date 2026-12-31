import { MAX_GUESSES, type Mark, WORD_LENGTH } from '@games/core'
import styles from './board.module.css'

export const MARK_WORDS: Record<Mark, string> = {
  right: 'right place',
  near: 'wrong place',
  absent: 'not in word',
}

/** "R right place, A wrong place", for screen readers. */
export function spokenGuess(guess: string, marks: readonly Mark[]): string {
  return marks.map((mark, i) => `${guess.charAt(i).toUpperCase()} ${MARK_WORDS[mark]}`).join(', ')
}

interface Props {
  guesses: readonly string[]
  marks: readonly Mark[][]
  /** Rows that are not marked yet. */
  typed?: readonly string[]
  /** The row that turns over now, if any. */
  revealing?: number | null
  /** Changes with every refused guess, which plays the shake again. */
  refusals?: number
  /** Leaves out unused rows and shrinks the tiles, for showing several boards at once. */
  small?: boolean
}

const NOTHING: readonly string[] = []
const PLACES = Array.from({ length: WORD_LENGTH }, (_, i) => i)

export function Board({
  guesses,
  marks,
  typed = NOTHING,
  revealing = null,
  refusals = 0,
  small = false,
}: Props) {
  const rows = small ? guesses.length : MAX_GUESSES
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset is for form controls, which tiles are not
    <div
      className={small ? `${styles.board} ${styles.small}` : styles.board}
      role="group"
      aria-label="Board"
    >
      {Array.from({ length: rows }, (_, row) => {
        const guess = guesses[row]
        const rowMarks = marks[row]
        if (guess !== undefined && rowMarks) {
          return (
            <div
              key={row}
              className={row === revealing ? `${styles.row} ${styles.reveal}` : styles.row}
              role="img"
              aria-label={`Guess ${row + 1}: ${spokenGuess(guess, rowMarks)}`}
            >
              {PLACES.map((i) => (
                <span key={i} className={`${styles.tile} ${styles[rowMarks[i] ?? 'absent']}`}>
                  {guess[i]}
                </span>
              ))}
            </div>
          )
        }
        const letters = typed[row - guesses.length] ?? ''
        const shaking = row === guesses.length && refusals > 0
        return (
          <div
            // A new key restarts the animation.
            key={shaking ? `${row}-${refusals}` : row}
            className={shaking ? `${styles.row} ${styles.shake}` : styles.row}
            role="img"
            aria-label={
              letters ? `Typed: ${letters.toUpperCase().split('').join(' ')}` : 'Empty row'
            }
          >
            {PLACES.map((i) => (
              <span key={i} className={letters[i] ? `${styles.tile} ${styles.typed}` : styles.tile}>
                {letters[i]}
              </span>
            ))}
          </div>
        )
      })}
    </div>
  )
}

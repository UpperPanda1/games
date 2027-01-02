import type { Direction } from '@games/core'
import { Arrow } from '../ui/arrow.tsx'
import controls from '../ui/controls.module.css'
import { keepFocus } from '../ui/keyboard.tsx'
import styles from './pad.module.css'
import { DIRECTION_WORDS } from './spoken.ts'

const PAD = [
  ['l', 'left'],
  ['u', 'up'],
  ['d', 'down'],
  ['r', 'right'],
] as const

/** Buttons for the four moves, as wide as the board. Always there for the Tab key. */
export function Pad({ move }: { move(direction: Direction): void }) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset is for form fields, which these are not
    <div className={styles.pad} role="group" aria-label="Move">
      {PAD.map(([direction, arrow]) => (
        <button
          key={direction}
          type="button"
          className={controls.button}
          aria-label={DIRECTION_WORDS[direction]}
          onPointerDown={keepFocus}
          onClick={() => move(direction)}
        >
          <Arrow to={arrow} />
        </button>
      ))}
    </div>
  )
}

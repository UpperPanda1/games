import { tileNumber } from '@games/core'
import type { CSSProperties } from 'react'
import styles from './board.module.css'
import type { Tile } from './tiles.ts'

/** From here on every tile looks like 2048 itself. */
const LAST_COLOR = 11

const ROWS = [0, 1, 2, 3]

interface Props {
  cells: readonly number[]
  tiles: readonly Tile[]
}

/** The cells stand still and are read out. The tiles lie over them and only move. */
export function Board2048({ cells, tiles }: Props) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset is for form fields, which these are not
    <div className={styles.board} role="group" aria-label="Board">
      {ROWS.map((row) => {
        const levels = cells.slice(row * 4, row * 4 + 4)
        const spoken = levels.map((level) => (level === 0 ? 'empty' : tileNumber(level))).join(', ')
        return (
          <div key={row} className={styles.row} role="img" aria-label={`Row ${row + 1}: ${spoken}`}>
            {levels.map((_, column) => (
              <span key={column} className={styles.cell} />
            ))}
          </div>
        )
      })}
      <div className={styles.tiles} aria-hidden="true">
        {tiles.map(({ key, cell, level, state }) => (
          <span
            key={key}
            className={styles.place}
            style={{ '--column': cell % 4, '--row': Math.floor(cell / 4) } as CSSProperties}
          >
            <span
              className={styles.tile}
              data-state={state}
              data-level={Math.min(level, LAST_COLOR)}
              data-digits={String(tileNumber(level)).length}
            >
              {tileNumber(level)}
            </span>
          </span>
        ))}
      </div>
    </div>
  )
}

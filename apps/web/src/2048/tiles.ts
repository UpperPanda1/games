import type { Position2048, Step2048 } from '@games/core'

/** One tile as the board draws it. It keeps its key while it slides, so that CSS can follow it. */
export interface Tile {
  key: number
  cell: number
  level: number
  /**
   * `made` and `new` came with the last move. `gone` is one of the two that a tile was made of: it
   * slides under that tile and stays there until the next move, so no timer has to clear it away.
   */
  state: 'here' | 'made' | 'new' | 'gone'
}

const CELLS = 16

/** Every move has 16 keys of its own, one for each cell. */
const keyOf = (moves: number, cell: number) => moves * CELLS + cell

/** A board that stands still. */
export function tilesOf({ cells, moves }: Position2048): Tile[] {
  return cells.flatMap((level, cell) =>
    level === 0 ? [] : [{ key: keyOf(moves.length, cell), cell, level, state: 'here' as const }],
  )
}

/** The tiles after a move. Those that stay keep their order, or the browser would restart them. */
export function tilesAfter(tiles: readonly Tile[], { position, to, added }: Step2048): Tile[] {
  const { cells, moves } = position
  const fresh = (cell: number, state: 'made' | 'new'): Tile => ({
    key: keyOf(moves.length, cell),
    cell,
    level: cells[cell] ?? 0,
    state,
  })
  const moved = tiles
    .filter(({ state }) => state !== 'gone')
    .map((tile): Tile => {
      const cell = to[tile.cell] ?? tile.cell
      return { ...tile, cell, state: cells[cell] === tile.level ? 'here' : 'gone' }
    })
  const made = new Set(moved.filter(({ state }) => state === 'gone').map(({ cell }) => cell))
  return [...moved, ...[...made].map((cell) => fresh(cell, 'made')), fresh(added, 'new')]
}

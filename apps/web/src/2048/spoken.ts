import { type Direction, type Turn2048, tileNumber } from '@games/core'
import type { Tile } from './tiles.ts'

export const DIRECTION_WORDS: Record<Direction, string> = {
  u: 'Up',
  r: 'Right',
  d: 'Down',
  l: 'Left',
}

export const points = (score: number) => score.toLocaleString('en')

/** What a move did, for someone who cannot see it. */
export function spokenTurn(
  { added, grid }: Turn2048,
  tiles: readonly Tile[],
  direction: Direction,
): string {
  const made = tiles.filter(({ state }) => state === 'made').map(({ level }) => tileNumber(level))
  const [row, column] = [Math.floor(added / 4) + 1, (added % 4) + 1]
  return [
    DIRECTION_WORDS[direction],
    made.length > 0 && `Made ${made.join(' and ')}`,
    `New ${tileNumber(grid.cells[added] ?? 0)} in row ${row}, column ${column}`,
    `Score ${grid.score}`,
  ]
    .filter(Boolean)
    .join('. ')
}

import { type Direction, highestTile, isOver2048, move2048, replay2048 } from '@games/core'
import type { Saved2048 } from '../src/lib/games-2048.ts'

export const idOf = (n: number) => n.toString(16).padStart(16, '0')

/** The moves of a game with this number, until its end or `most` moves. */
export function movesOf(n: number, most = 100_000, order: Direction[] = ['l', 'd', 'r', 'u']) {
  const id = idOf(n)
  let position = replay2048(id, '')
  while (position.moves.length < most) {
    const at = position
    const step = order.map((direction) => move2048(id, at, direction)).find(Boolean)
    if (!step) break
    position = step.position
  }
  return position.moves
}

/** What the browser keeps of such a game. */
export function savedOf(n: number, moves: string, more: Partial<Saved2048> = {}): Saved2048 {
  const position = replay2048(idOf(n), moves)
  return {
    moves,
    state: isOver2048(position) ? 'over' : 'open',
    n: moves.length,
    score: position.score,
    top: highestTile(position.cells),
    at: 1000,
    imported: false,
    ...more,
  }
}

import { type Direction, move2048, replay2048, type Sent2048 } from '@games/core'

/** A game with this number, played until `most` moves or its end. */
export function played2048(n: number, most = 100_000, order: Direction[] = ['l', 'd', 'r', 'u']) {
  const id = n.toString(16).padStart(16, '0')
  let position = replay2048(id, '')
  while (position.moves.length < most) {
    const at = position
    const step = order.map((direction) => move2048(id, at, direction)).find(Boolean)
    if (!step) break
    position = step.position
  }
  return { id, ...position }
}

export const sent2048 = (
  { id, moves }: { id: string; moves: string },
  more: Partial<Sent2048> = {},
): Sent2048 => ({ id, moves, left: false, imported: false, at: 5, ...more })

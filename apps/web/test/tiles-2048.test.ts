import { type Direction, move2048, replay2048 } from '@games/core'
import { expect, it } from 'vitest'
import { type Tile, tilesAfter, tilesOf } from '../src/2048/tiles.ts'
import { idOf, movesOf } from './play-2048.ts'

const seen = (tiles: readonly Tile[]) => {
  const cells = new Array<number>(16).fill(0)
  for (const { cell, level, state } of tiles) if (state !== 'gone') cells[cell] = level
  return cells
}

it('always shows the board of the rules, with a key of its own for each tile', () => {
  const id = idOf(7)
  let position = replay2048(id, '')
  let tiles: readonly Tile[] = tilesOf({ cells: position.cells, n: position.moves.length })
  for (const direction of movesOf(7)) {
    const step = move2048(id, position, direction as Direction)
    if (!step) throw new Error('not possible')
    const before = new Map(tiles.map((tile) => [tile.key, tile]))
    tiles = tilesAfter(tiles, step)
    position = step.position
    expect(seen(tiles)).toEqual(position.cells)
    expect(new Set(tiles.map(({ key }) => key)).size).toBe(tiles.length)
    // Two go for each one that is made, and lie in the same cell.
    const cellsOf = (state: Tile['state']) =>
      tiles.filter((tile) => tile.state === state).map(({ cell }) => cell)
    expect(cellsOf('gone').toSorted()).toEqual([...cellsOf('made'), ...cellsOf('made')].toSorted())
    expect(cellsOf('new')).toEqual([step.added])
    // What was there stays the same element, in the same order.
    const old = tiles.filter(({ key }) => before.has(key)).map(({ key }) => key)
    expect(old).toEqual([...before.values()].filter((t) => t.state !== 'gone').map((t) => t.key))
  }
})

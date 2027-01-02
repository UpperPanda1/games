import { describe, expect, it } from 'vitest'
import {
  canMove2048,
  DIRECTIONS,
  type Direction,
  isOver2048,
  MOST_MOVES_2048,
  move2048,
  newGameId,
  type Position2048,
  replay2048,
} from '../../src/index.ts'

const ID = '00c0ffee12345678'

/** A board from the numbers on its tiles, row by row. */
const board = (...numbers: number[]): Position2048 => ({
  cells: Uint8Array.from(numbers, (number) => (number === 0 ? 0 : Math.log2(number))),
  score: 0,
  moves: '',
})
const numbers = (cells: Uint8Array) => Array.from(cells, (level) => (level === 0 ? 0 : 2 ** level))

/** What a move makes of one row, before the new tile comes. */
function row(direction: Direction, ...tiles: number[]) {
  const step = move2048(ID, board(...tiles, ...Array<number>(12).fill(0)), direction)
  if (!step) return null
  const cells = step.position.cells.slice(0, 4)
  if (step.added < 4) cells[step.added] = 0
  return { row: numbers(cells), gained: step.gained }
}

/** Plays on with the first of these directions that works, until the end or `most` moves. */
function play(id: string, order: readonly Direction[], most = MOST_MOVES_2048): Position2048 {
  let position = replay2048(id, '')
  while (position.moves.length < most) {
    const step = order.map((direction) => move2048(id, position, direction)).find(Boolean)
    if (!step) return position
    position = step.position
  }
  return position
}

describe('a move', () => {
  it.each([
    ['slides over empty cells', [0, 2, 0, 4], [2, 4, 0, 0], 0],
    ['joins two equal tiles', [2, 0, 0, 2], [4, 0, 0, 0], 4],
    ['joins each tile only once', [2, 2, 2, 2], [4, 4, 0, 0], 8],
    ['does not join a tile that was just made', [4, 2, 2, 0], [4, 4, 0, 0], 4],
    ['joins the pair nearest to the edge', [2, 2, 2, 0], [4, 2, 0, 0], 4],
    ['does not join over another tile', [0, 2, 4, 2], [2, 4, 2, 0], 0],
  ])('%s', (_, before, after, gained) => {
    expect(row('l', ...before)).toEqual({ row: after, gained })
    expect(row('r', ...before.toReversed())).toEqual({ row: after.toReversed(), gained })
  })

  it('works up and down in the same way', () => {
    const column = [2, 0, 0, 0, 2, 0, 0, 0, 4, 0, 0, 0, 0, 0, 0, 0]
    const up = move2048(ID, board(...column), 'u')
    const down = move2048(ID, board(...column), 'd')
    expect([0, 4].map((cell) => up?.position.cells[cell])).toEqual([2, 2])
    expect([8, 12].map((cell) => down?.position.cells[cell])).toEqual([2, 2])
    expect([up?.gained, down?.gained]).toEqual([4, 4])
  })

  it('is refused when nothing would move', () => {
    expect(row('l', 2, 4, 8, 0)).toBeNull()
  })

  it('adds one tile, a 2 or a 4, on an empty cell, and leaves the old board as it was', () => {
    const before = board(0, 2, 0, 0, ...Array<number>(12).fill(0))
    const step = move2048(ID, before, 'l')
    expect(numbers(before.cells)[1]).toBe(2)
    expect(step?.position.cells.filter(Boolean)).toHaveLength(2)
    expect([1, 2]).toContain(step?.position.cells[step.added])
    expect(step?.position.moves).toBe('l')
  })

  it('says where each tile went, for the animation', () => {
    const step = move2048(ID, board(2, 0, 2, 4, ...Array<number>(12).fill(0)), 'l')
    expect([step?.to[0], step?.to[2], step?.to[3]]).toEqual([0, 0, 1])
  })
})

describe('the tiles of a game', () => {
  it('follow from its number and never change, or saved games would become worthless', () => {
    // These values may never be edited. See "The number of a game" in docs/phase-6.md.
    const position = play(ID, ['l', 'd', 'r', 'u'], 60)
    expect({ cells: [...position.cells].join(), score: position.score }).toMatchInlineSnapshot(`
      {
        "cells": "1,2,0,0,4,3,1,0,3,5,3,1,5,1,4,2",
        "score": 384,
      }
    `)
  })

  it('start with two', () => {
    expect(replay2048(ID, '').cells.filter(Boolean)).toHaveLength(2)
  })

  it('differ between games', () => {
    const starts = Array.from({ length: 200 }, (_, n) =>
      replay2048(n.toString(16).padStart(16, '0'), '').cells.join(),
    )
    expect(new Set(starts).size).toBeGreaterThan(100)
  })

  it('are a 4 one time in ten, and come up on every cell', () => {
    let fours = 0
    const games = 20_000
    const places = new Array<number>(16).fill(0)
    for (let n = 0; n < games; n++) {
      const { cells } = replay2048(`${n.toString(16).padStart(8, '0')}deadbeef`, '')
      cells.forEach((level, cell) => {
        if (level > 0) places[cell] = (places[cell] ?? 0) + 1
        if (level === 2) fours++
      })
    }
    expect(fours / (2 * games)).toBeCloseTo(0.1, 2)
    for (const times of places) expect(times / games).toBeCloseTo(2 / 16, 1)
  })

  it('have a number of 16 letters made from the randomness passed in', () => {
    let n = 0
    expect(newGameId((max) => n++ % max)).toBe('0123456789abcdef')
  })
})

describe('a game played again', () => {
  const played = play(ID, ['l', 'd', 'r', 'u'])

  it('comes to the same board and score', () => {
    const again = replay2048(ID, played.moves)
    expect(again).toEqual(played)
    expect(again.score).toBeGreaterThan(0)
  })

  it('ends at the first move that is not possible', () => {
    const blocked = played.moves
    expect(replay2048(ID, `${blocked}lrud`).moves).toBe(blocked)
  })

  it('goes on to the end of the longest game and no further', () => {
    // Left and right alone never end a game on an empty board, so this needs no good player.
    expect(MOST_MOVES_2048).toBe(20_000)
    expect(isOver2048({ ...replay2048(ID, ''), moves: 'l'.repeat(MOST_MOVES_2048) })).toBe(true)
  })
})

describe('the end', () => {
  const full = [2, 4, 2, 4, 4, 2, 4, 2, 2, 4, 2, 4, 4, 2, 4, 2]

  it('comes when the board is full and no two neighbors are equal', () => {
    const position = board(...full)
    expect(isOver2048(position)).toBe(true)
    expect(DIRECTIONS.every((direction) => move2048(ID, position, direction) === null)).toBe(true)
  })

  it('does not come while a pair or an empty cell is left', () => {
    expect(canMove2048(board(...full.with(15, 4)).cells)).toBe(true)
    expect(canMove2048(board(...full.with(12, 2)).cells)).toBe(true)
    expect(canMove2048(board(...full.with(5, 0)).cells)).toBe(true)
  })

  it('does not join the last cell of a row with the first of the next', () => {
    const position = board(2, 4, 2, 8, 8, 2, 4, 2, 2, 4, 2, 4, 4, 2, 4, 2)
    expect(canMove2048(position.cells)).toBe(false)
  })
})

import { type BoardView2048, type Grid2048, play2048, start2048 } from '@games/core'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  adopt,
  isDone,
  keepWaiting,
  moveOwn,
  nextLot,
  type OwnBoard,
  openOwn,
  settleOwn,
} from '../src/2048/room/own-board.ts'
import { advance, follow } from '../src/2048/room/use-playback.ts'
import { tilesOf } from '../src/2048/tiles.ts'
import { idOf, movesOf } from './play-2048.ts'

const ID = idOf(1)
const MOVES = movesOf(1, 40)
const viewOf = (grid: Grid2048, more: Partial<BoardView2048> = {}): BoardView2048 => ({
  seat: 0,
  top: 1,
  state: 'open',
  won: false,
  id: ID,
  last: null,
  ...grid,
  ...more,
})
const at = (n: number) => play2048(ID, start2048(ID), MOVES.slice(0, n))
const play = (own: OwnBoard, moves: string) =>
  [...moves].reduce((now, move) => moveOwn(now, move as 'u') ?? now, own)

beforeEach(() => localStorage.clear())

describe('the own board', () => {
  it('runs ahead, and drops what the room has by now', () => {
    let own = play(adopt(viewOf(at(0))), MOVES.slice(0, 12))
    expect(own.grid).toEqual(at(12))
    expect(nextLot(own)).toEqual({ from: 0, score: 0, moves: MOVES.slice(0, 12) })
    own = { ...own, sent: 12 }
    expect(nextLot(own)).toBeNull()
    own = play(own, MOVES.slice(12, 20))
    const { tiles } = own
    own = settleOwn(own, viewOf(at(12)))
    expect(own).toMatchObject({ waiting: MOVES.slice(12, 20), sent: 0, grid: at(20) })
    // Or a slide that is under way would jump.
    expect(own.tiles).toBe(tiles)
    expect(nextLot(own)).toMatchObject({ from: 12, score: at(12).score })
  })

  it('stays as it is when only the others have moved', () => {
    const own = { ...play(adopt(viewOf(at(5))), MOVES.slice(5, 8)), sent: 3 }
    expect(settleOwn(own, viewOf(at(5)))).toMatchObject({ sent: 3, waiting: MOVES.slice(5, 8) })
  })

  it('gives way when another device has gone on, even with the same number of moves', () => {
    const own = play(adopt(viewOf(at(10))), MOVES.slice(10, 15))
    for (const order of ['rdlu', 'uldr', 'ludr']) {
      let other = at(10)
      while (other.n < 13) {
        const before = other.n
        for (const move of order) {
          other = play2048(ID, other, move)
          if (other.n > before) break
        }
      }
      const settled = settleOwn(own, viewOf(other))
      const agrees = at(13).cells.every((level, cell) => level === other.cells[cell])
      if (agrees) continue
      expect(settled).toMatchObject({ waiting: '', grid: other })
    }
    expect(settleOwn(own, viewOf(at(30)))).toMatchObject({ waiting: '', grid: at(30) })
    expect(settleOwn(own, viewOf(at(3)))).toMatchObject({ waiting: '', grid: at(3) })
  })

  it('brings moves back that a closed tab could not send', () => {
    keepWaiting(play(adopt(viewOf(at(10))), MOVES.slice(10, 25)))
    expect(openOwn(viewOf(at(10)))).toMatchObject({ waiting: MOVES.slice(10, 25), grid: at(25) })
    // The room had got some of them after all.
    expect(openOwn(viewOf(at(18)))).toMatchObject({ waiting: MOVES.slice(18, 25) })
    expect(openOwn(viewOf(at(30))).waiting).toBe('')
    expect(openOwn(viewOf(at(10), { id: idOf(2) })).waiting).toBe('')
    expect(openOwn(viewOf(at(10), { state: 'quit' })).waiting).toBe('')
    keepWaiting(adopt(viewOf(at(10))))
    expect(localStorage.length).toBe(0)
  })

  it('keeps the moves of several games apart, until their rooms are gone', () => {
    keepWaiting(play(adopt(viewOf(at(10))), MOVES.slice(10, 12)))
    const other = viewOf(start2048(idOf(2)), { id: idOf(2) })
    keepWaiting(openOwn(other))
    expect(openOwn(viewOf(at(10))).waiting).toBe(MOVES.slice(10, 12))
    const old = JSON.parse(localStorage.getItem(`room-2048:${ID}`) ?? '{}')
    localStorage.setItem(`room-2048:${ID}`, JSON.stringify({ ...old, at: 1000 }))
    openOwn(other)
    expect(localStorage.length).toBe(0)
  })

  it('sends the rest behind a lot that is on its way, when there is no later', () => {
    const own = { ...play(adopt(viewOf(at(0))), MOVES.slice(0, 20)), sent: 8 }
    expect(nextLot(own)).toBeNull()
    expect(nextLot(own, true)).toEqual({ from: 8, score: at(8).score, moves: MOVES.slice(8, 20) })
    // The first answer must not send the second lot again.
    const settled = settleOwn({ ...own, sent: 20 }, viewOf(at(8)))
    expect(settled).toMatchObject({ sent: 12, waiting: MOVES.slice(8, 20) })
    expect(settleOwn(settled, viewOf(at(20)))).toMatchObject({ sent: 0, waiting: '' })
  })

  it.each(['{', 'null', '{"id":5}', `{"id":"${ID}","waiting":"u"}`])(
    'is not hurt by %s in the storage',
    (text) => {
      localStorage.setItem(`room-2048:${ID}`, text)
      expect(openOwn(viewOf(at(10)))).toMatchObject({ waiting: '', grid: at(10) })
    },
  )

  it('sends no more than a lot can hold', () => {
    const own = { ...adopt(viewOf(at(0))), waiting: 'u'.repeat(700) }
    expect(nextLot(own)?.moves).toHaveLength(500)
  })

  it('knows the end of each game', () => {
    const grid = { cells: [7, ...Array<number>(15).fill(0)], score: 0, n: 100 }
    expect(isDone(grid, { mode: 'race', tile: 7, rounds: 1 })).toBe(true)
    expect(isDone(grid, { mode: 'race', tile: 8, rounds: 1 })).toBe(false)
    expect(isDone(grid, { mode: 'moves', moves: 100, rounds: 1 })).toBe(true)
    expect(isDone(grid, { mode: 'time', minutes: 1, rounds: 1 })).toBe(false)
    const stuck = [1, 2, 1, 2, 2, 1, 2, 1, 1, 2, 1, 2, 2, 1, 2, 1]
    expect(isDone({ ...grid, cells: stuck }, { mode: 'long', end: 'all' })).toBe(true)
  })
})

describe('a board that is watched', () => {
  const shownAt = (n: number) => {
    const seen = viewOf(at(n), { last: '' })
    return { seen, grid: seen, tiles: tilesOf(seen), queue: '' }
  }
  const lot = (from: number, to: number) => viewOf(at(to), { last: MOVES.slice(from, to) })

  it('plays back each lot, one move after the other', () => {
    let shown = follow(shownAt(5), lot(5, 9))
    expect(shown.queue).toBe(MOVES.slice(5, 9))
    shown = follow(advance(shown), lot(9, 12))
    while (shown.queue) shown = advance(shown)
    expect(shown.grid).toEqual(at(12))
  })

  it('shows a lot once, although other views repeat it', () => {
    const shown = follow(shownAt(5), lot(5, 9))
    expect(follow(shown, lot(5, 9)).queue).toBe(MOVES.slice(5, 9))
  })

  it('jumps when something is missing, and ahead when much has come', () => {
    expect(follow(shownAt(5), lot(8, 12))).toMatchObject({ queue: '', grid: { n: 12 } })
    const far = follow(shownAt(0), lot(0, 40))
    expect(far.queue).toHaveLength(30)
    expect(far.grid).toEqual(at(10))
  })
})

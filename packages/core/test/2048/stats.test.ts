import { describe, expect, it } from 'vitest'
import {
  bestGames2048,
  byHighestTile,
  type Friend2048,
  figure2048,
  type Result2048,
  rank2048,
  statistics2048,
} from '../../src/index.ts'

const game = (score: number, top: number, at = 1): Result2048 => ({
  id: String(at),
  score,
  top,
  n: 10,
  at,
})
const GAMES = [game(3000, 8, 1), game(20_000, 11, 2), game(3000, 9, 3), game(45_000, 12, 4)]

describe('the figures of a player', () => {
  it('are best, sum, average, highest tile and how often 2048 was reached', () => {
    expect(statistics2048(GAMES)).toEqual({
      played: 4,
      best: 45_000,
      top: 12,
      total: 71_000,
      average: 17_750,
      reached: 2,
    })
  })

  it('are empty without a game', () => {
    expect(statistics2048([])).toMatchObject({ played: 0, best: 0, average: null })
  })
})

it('puts the best games first, and the earlier of two equal ones', () => {
  expect(bestGames2048(GAMES, 3).map(({ at }) => at)).toEqual([4, 2, 1])
})

it('counts the games for each highest tile, without gaps and highest first', () => {
  expect(byHighestTile(GAMES)).toEqual([
    { top: 12, games: 1 },
    { top: 11, games: 1 },
    { top: 10, games: 0 },
    { top: 9, games: 1 },
    { top: 8, games: 1 },
  ])
  expect(byHighestTile([])).toEqual([])
})

describe('the board of friends', () => {
  const person = (username: string, more: Partial<Friend2048>): Friend2048 => ({
    username,
    name: username,
    week: 0,
    best: 0,
    top: 0,
    total: 0,
    played: 0,
    rooms: 0,
    ...more,
  })
  const ana = person('ana', { best: 900, top: 7, total: 9000, played: 10, week: 300 })
  const ben = person('ben', { best: 5000, top: 9, total: 5000, played: 1 })
  const cleo = person('cleo', {})

  it('needs 10 games for an average', () => {
    expect(figure2048('average', ana)).toBe(900)
    expect(figure2048('average', ben)).toBeNull()
  })

  it('ranks by any figure, and gives no place to someone without one', () => {
    const places = (by: Parameters<typeof rank2048>[0]) =>
      rank2048(by, [cleo, ana, ben]).map(({ person, place }) => [person.username, place])
    expect(places('best')).toEqual([
      ['ben', 1],
      ['ana', 2],
      ['cleo', null],
    ])
    expect(places('week')[0]).toEqual(['ana', 1])
    expect(places('average')[0]).toEqual(['ana', 1])
  })
})

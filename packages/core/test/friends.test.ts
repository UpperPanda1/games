import { describe, expect, it } from 'vitest'
import { bestStreak, type Friend, figure, rank, weekPoints, weekStart } from '../src/friends.ts'

const person = (username: string, tally: Partial<Friend> = {}): Friend => ({
  username,
  name: username,
  points: 0,
  played: 0,
  won: 0,
  guesses: 0,
  streak: 0,
  roomsPlayed: 0,
  roomsWon: 0,
  ...tally,
})
const places = (rows: ReturnType<typeof rank>) => rows.map((r) => [r.person.username, r.place])

describe('counting', () => {
  it('finds the most wins in a row', () => {
    expect(['', '0', '1', '110111011', '0011'].map(bestStreak)).toEqual([0, 0, 1, 3, 2])
  })

  it('gives points for the first ten puzzles of each day', () => {
    const day = 86_400_000
    const games = Array.from({ length: 12 }, (_, i) => [day + i, i === 0 ? 0 : 3] as const)
    // The miss at the start takes one of the ten places.
    expect(weekPoints(games)).toBe(27)
    expect(weekPoints([...games, [2 * day, 5]])).toBe(32)
  })
})

describe('a leaderboard', () => {
  it('puts the best first, and equal figures share a place', () => {
    const people = [
      person('ana', { points: 5 }),
      person('ben', { points: 9 }),
      person('cleo', { points: 5 }),
      person('dev', { points: 1 }),
    ]
    expect(places(rank('week', people))).toEqual([
      ['ben', 1],
      ['ana', 2],
      ['cleo', 2],
      ['dev', 4],
    ])
  })

  it('takes the lowest average, and only from ten games on', () => {
    const people = [
      person('ana', { played: 10, guesses: 40 }),
      person('lucky', { played: 9, guesses: 18 }),
      person('ben', { played: 100, guesses: 390 }),
    ]
    const rows = rank('average', people)
    expect(places(rows)).toEqual([
      ['ben', 1],
      ['ana', 2],
      ['lucky', null],
    ])
    expect(rows.map((row) => row.value)).toEqual([3.9, 4, null])
  })

  it('gives no place for nothing', () => {
    expect(places(rank('rooms', [person('ben'), person('ana')]))).toEqual([
      ['ana', null],
      ['ben', null],
    ])
  })

  it('knows every figure', () => {
    const ana = person('ana', { points: 1, played: 20, won: 15, streak: 6, roomsWon: 7 })
    const figures = (['week', 'solved', 'rate', 'streak', 'rooms'] as const).map((board) =>
      figure(board, ana),
    )
    expect(figures).toEqual([1, 15, 75, 6, 7])
  })
})

describe('the week', () => {
  it.each([
    ['2026-12-28T00:00:00Z', '2026-12-28T00:00:00.000Z'],
    ['2026-12-27T23:59:59Z', '2026-12-21T00:00:00.000Z'],
    ['2027-01-03T12:00:00Z', '2026-12-28T00:00:00.000Z'],
  ])('of %s starts on Monday, %s', (now, monday) => {
    expect(new Date(weekStart(Date.parse(now))).toISOString()).toBe(monday)
  })
})

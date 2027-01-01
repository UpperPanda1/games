import { describe, expect, it } from 'vitest'
import { numberOf } from '../src/dates.ts'
import { type FinishedGame, statistics, streak } from '../src/stats.ts'

const DAY = 86_400_000
const dayNumber = (time: number) => Math.floor(time / DAY)
const rest = { guesses: [], answer: 'crane' }
const won = (no: number, n: number, day: number): FinishedGame => ({
  no,
  status: 'won',
  n,
  finishedAt: day * DAY + no,
  ...rest,
})
const lost = (no: number, day: number): FinishedGame => ({
  no,
  status: 'lost',
  n: 6,
  finishedAt: day * DAY + no,
  ...rest,
})
const stats = (games: FinishedGame[], today = 100, count = 400) =>
  statistics(games, { count, today, dayNumber })

describe('streak', () => {
  it('counts the run at the end and the longest one', () => {
    expect(streak([true, true, true, false, true])).toEqual({ current: 1, best: 3 })
    expect(streak([true, false])).toEqual({ current: 0, best: 1 })
    expect(streak([])).toEqual({ current: 0, best: 0 })
  })
})

describe('statistics', () => {
  it('is empty before the first game', () => {
    expect(stats([])).toEqual({
      played: 0,
      won: 0,
      average: null,
      spread: [0, 0, 0, 0, 0, 0],
      winStreak: { current: 0, best: 0 },
      dayStreak: { current: 0, best: 0 },
      months: { completed: 0, total: 13 },
      years: [
        { year: 2021, finished: 0, total: 196, average: null },
        { year: 2022, finished: 0, total: 204, average: null },
      ],
    })
  })

  it('counts the win streak in the order played, not by puzzle number', () => {
    const games = [won(9, 3, 10), lost(1, 11), won(5, 4, 12), won(2, 4, 13)]
    expect(stats(games).winStreak).toEqual({ current: 2, best: 2 })
    expect(stats(games.toReversed()).winStreak).toEqual({ current: 2, best: 2 })
  })

  it('keeps a day streak alive until a whole day was missed', () => {
    const games = [won(1, 3, 97), won(2, 3, 98), won(3, 3, 98), lost(4, 99)]
    expect(stats(games, 99).dayStreak).toEqual({ current: 3, best: 3 })
    expect(stats(games, 100).dayStreak).toEqual({ current: 3, best: 3 })
    expect(stats(games, 101).dayStreak).toEqual({ current: 0, best: 3 })
  })

  it('survives a device clock that was set forward and back', () => {
    expect(stats([won(1, 3, 100), won(2, 3, 105)], 100).dayStreak).toEqual({ current: 1, best: 1 })
  })

  // 400 puzzles reach from June 2021 to July 2022, and that July has not ended.
  it('counts a month only when every day of it is finished', () => {
    const first = numberOf('2021-07-01') ?? 0
    const july = Array.from({ length: 31 }, (_, i) => won(first + i, 4, i))
    expect(stats(july).months).toEqual({ completed: 1, total: 13 })
    expect(stats(july.slice(1)).months).toEqual({ completed: 0, total: 13 })
  })

  it('does not ask for days that are not open yet, nor count the unfinished month', () => {
    // 45 puzzles reach to August 2, 2021.
    expect(stats([], 100, 45).months).toEqual({ completed: 0, total: 2 })
    expect(stats([], 100, 45).years).toEqual([
      { year: 2021, finished: 0, total: 45, average: null },
    ])
  })

  it('averages each year of puzzles, with a loss as 7', () => {
    const later = numberOf('2022-01-01') ?? 0
    expect(stats([won(0, 3, 1), lost(1, 1), won(later, 2, 1)]).years).toEqual([
      { year: 2021, finished: 2, total: 196, average: 5 },
      { year: 2022, finished: 1, total: 204, average: 2 },
    ])
  })
})

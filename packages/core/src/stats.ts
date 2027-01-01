import { dayOf } from './dates.ts'
import type { Status } from './game.ts'
import { type Summary, summarize } from './score.ts'

export interface FinishedGame {
  no: number
  status: Exclude<Status, 'playing'>
  n: number
  finishedAt: number
  guesses: readonly string[]
  answer: string
}

export interface Streak {
  current: number
  best: number
}

export interface YearRow {
  year: number
  finished: number
  /** Puzzles of that year that can be played. */
  total: number
  average: number | null
}

export interface Statistics extends Summary {
  /** Wins in a row, in the order played. */
  winStreak: Streak
  /** Days in a row with at least one finished puzzle, on the player's own calendar. */
  dayStreak: Streak
  /** Calendar months of puzzles, counting only those that have ended. */
  months: { completed: number; total: number }
  years: YearRow[]
}

interface Context {
  /** How many puzzles are open. */
  count: number
  today: number
  /** The running number of the local calendar day that a time falls on. */
  dayNumber(time: number): number
}

export function statistics(
  games: readonly FinishedGame[],
  { count, today, dayNumber }: Context,
): Statistics {
  const inOrder = games.toSorted((a, b) => a.finishedAt - b.finishedAt)
  return {
    ...summarize(games),
    winStreak: streak(inOrder.map((game) => game.status === 'won')),
    dayStreak: dayStreak(
      inOrder.map((game) => dayNumber(game.finishedAt)),
      today,
    ),
    ...calendar(games, count),
  }
}

export function streak(runs: readonly boolean[]): Streak {
  let current = 0
  let best = 0
  for (const going of runs) {
    current = going ? current + 1 : 0
    best = Math.max(best, current)
  }
  return { current, best }
}

function dayStreak(days: readonly number[], today: number): Streak {
  const played = new Set(days)
  // Today counts once something is finished. Until then yesterday keeps the streak alive.
  let last = played.has(today) ? today : today - 1
  let current = 0
  while (played.has(last--)) current++

  let best = 0
  for (const day of played) {
    if (played.has(day - 1)) continue
    let length = 1
    while (played.has(day + length)) length++
    best = Math.max(best, length)
  }
  return { current, best }
}

function calendar(
  games: readonly FinishedGame[],
  count: number,
): Pick<Statistics, 'months' | 'years'> {
  const byNumber = new Map(games.map((game) => [game.no, game]))
  const years = new Map<number, { total: number; games: FinishedGame[] }>()
  const months = { completed: 0, total: 0 }
  let whole = true
  for (let no = 0; no < count; no++) {
    const year = Number(dayOf(no).slice(0, 4))
    const row = years.get(year) ?? { total: 0, games: [] }
    years.set(year, row)
    row.total++
    const game = byNumber.get(no)
    if (game) row.games.push(game)
    else whole = false

    if (dayOf(no + 1).endsWith('-01')) {
      months.total++
      if (whole) months.completed++
      whole = true
    }
  }
  return {
    months,
    years: [...years].map(([year, row]) => ({
      year,
      finished: row.games.length,
      total: row.total,
      average: summarize(row.games).average,
    })),
  }
}

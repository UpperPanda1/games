import { MAX_GUESSES, type Status } from './game.ts'

/** What a loss counts as in averages and in room tie-breaks. */
export const LOSS_AS_GUESSES = MAX_GUESSES + 1

export function soloPoints(status: Status, guesses: number): number {
  return status === 'won' ? LOSS_AS_GUESSES - guesses : 0
}

/** Points for a solved room round. The time part stays below 100, so it never beats a guess. */
export function roomPoints(guesses: number, timeLeft: number, limit: number): number {
  const share = Math.min(Math.max(timeLeft / limit, 0), 1)
  return (LOSS_AS_GUESSES - guesses) * 100 + Math.floor(99 * share)
}

export interface Summary {
  played: number
  won: number
  average: number | null
  /** How many games were won in 1, 2, … 6 guesses. */
  spread: number[]
}

export function summarize(games: Iterable<{ status: Status; n: number }>): Summary {
  const spread = Array<number>(MAX_GUESSES).fill(0)
  let played = 0
  let won = 0
  let sum = 0
  for (const { status, n } of games) {
    if (status === 'playing') continue
    played++
    if (status === 'won') {
      won++
      spread[n - 1] = (spread[n - 1] ?? 0) + 1
    }
    sum += status === 'won' ? n : LOSS_AS_GUESSES
  }
  return { played, won, average: played ? sum / played : null, spread }
}

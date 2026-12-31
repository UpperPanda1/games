import { keepsHints, statusOf } from './game.ts'

/** One saved game, as the browser and the server send it to each other. */
export interface SyncedGame {
  no: number
  guesses: readonly string[]
  hard: boolean
  /** Played without an account and added later. It earns no points on a board. */
  imported: boolean
  /** When the game was won or lost, or null while it goes on. */
  finishedAt: number | null
}

/** The most games in one request, so that checking them stays far below the time limit. */
export const SYNC_LIMIT = 200

/**
 * Whether a copy takes the place of the stored one. For finished games the result is the same
 * whichever copy arrives first. `SAVE_GAMES` in the API holds the same rule in SQL.
 */
export function replaces(incoming: SyncedGame, stored: SyncedGame): boolean {
  if (stored.finishedAt === null) {
    return incoming.finishedAt !== null || continues(incoming.guesses, stored.guesses)
  }
  if (incoming.finishedAt === null) return false
  if (incoming.finishedAt !== stored.finishedAt) return incoming.finishedAt < stored.finishedAt
  if (incoming.guesses.length !== stored.guesses.length) {
    return incoming.guesses.length < stored.guesses.length
  }
  return incoming.guesses.join() < stored.guesses.join()
}

function continues(longer: readonly string[], shorter: readonly string[]): boolean {
  return longer.length > shorter.length && shorter.every((guess, i) => guess === longer[i])
}

/**
 * The game as the guesses tell it. Never refuses one, because a browser would send it again
 * forever. Whatever does not follow from the guesses and the clock is corrected.
 */
export function settle(game: SyncedGame, answer: string, now: number): SyncedGame {
  // More guesses can follow the answer when the owner corrected the word after the game.
  const end = game.guesses.indexOf(answer)
  const guesses = end === -1 ? game.guesses : game.guesses.slice(0, end + 1)
  const over = statusOf(guesses, answer) !== 'playing'
  return {
    ...game,
    guesses,
    hard: game.hard && keepsHints(guesses, answer),
    finishedAt: over ? Math.min(game.finishedAt ?? now, now) : null,
  }
}

const HARD = 1
const IMPORTED = 2

/** One line for each game: number, flags, time of the finish or 0, guesses. */
export function encodeGames(games: readonly SyncedGame[]): string {
  return games
    .map(({ no, guesses, hard, imported, finishedAt }) => {
      const flags = (hard ? HARD : 0) + (imported ? IMPORTED : 0)
      return `${no} ${flags} ${finishedAt ?? 0} ${guesses.join()}`
    })
    .join('\n')
}

const LINE = /^(\d{1,5}) ([0-3]) (\d{1,15}) ([a-z]{5}(?:,[a-z]{5}){0,5})$/

/** Null if any line is not exactly what `encodeGames` writes. */
export function decodeGames(text: string): SyncedGame[] | null {
  if (text === '') return []
  const games: SyncedGame[] = []
  for (const line of text.split('\n')) {
    const [, no, flags, at, guesses] = LINE.exec(line) ?? []
    if (guesses === undefined) return null
    games.push({
      no: Number(no),
      guesses: guesses.split(','),
      hard: (Number(flags) & HARD) !== 0,
      imported: (Number(flags) & IMPORTED) !== 0,
      finishedAt: Number(at) || null,
    })
  }
  return games
}

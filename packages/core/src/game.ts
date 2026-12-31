import { mark } from './mark.ts'

export const WORD_LENGTH = 5
export const MAX_GUESSES = 6

export type Status = 'playing' | 'won' | 'lost'

export interface Game {
  answer: string
  guesses: readonly string[]
  hard: boolean
}

export type GuessProblem =
  | { kind: 'over' }
  | { kind: 'short' }
  | { kind: 'unknown' }
  | { kind: 'hard-place'; letter: string; place: number }
  | { kind: 'hard-letter'; letter: string; count: number }

export function statusOf(guesses: readonly string[], answer: string): Status {
  if (guesses.at(-1) === answer) return 'won'
  return guesses.length >= MAX_GUESSES ? 'lost' : 'playing'
}

/** Why a guess cannot be played, or null when it can. `word` must be lower case. */
export function checkGuess(
  word: string,
  game: Game,
  words: { has(word: string): boolean },
): GuessProblem | null {
  if (statusOf(game.guesses, game.answer) !== 'playing') return { kind: 'over' }
  if (!/^[a-z]{5}$/.test(word)) return { kind: 'short' }
  // New answers can be missing from the list, and the answer must never be refused.
  if (word !== game.answer && !words.has(word)) return { kind: 'unknown' }
  return game.hard ? checkHints(word, game) : null
}

/** Hard mode: every hint shown so far must be used. */
function checkHints(word: string, { guesses, answer }: Game): GuessProblem | null {
  const needed = new Map<string, number>()
  for (const guess of guesses) {
    const shown = new Map<string, number>()
    for (const [i, current] of mark(guess, answer).entries()) {
      if (current === 'absent') continue
      const letter = guess.charAt(i)
      if (current === 'right' && word[i] !== letter) {
        return { kind: 'hard-place', letter, place: i + 1 }
      }
      shown.set(letter, (shown.get(letter) ?? 0) + 1)
    }
    for (const [letter, count] of shown) {
      needed.set(letter, Math.max(count, needed.get(letter) ?? 0))
    }
  }
  for (const [letter, count] of needed) {
    if (word.split(letter).length - 1 < count) return { kind: 'hard-letter', letter, count }
  }
  return null
}

/** Whether a whole game was played by the rule of hard mode. */
export function keepsHints(guesses: readonly string[], answer: string): boolean {
  return guesses.every(
    (guess, i) => checkHints(guess, { answer, guesses: guesses.slice(0, i), hard: true }) === null,
  )
}

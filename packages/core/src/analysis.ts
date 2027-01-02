import { mark } from './mark.ts'
import { LOSS_AS_GUESSES, type Summary, summarize } from './score.ts'
import type { FinishedGame } from './stats.ts'
import type { WordList } from './word-list.ts'

/** Fewer games than this say more about luck than about play. */
export const ENOUGH_TO_JUDGE = 5

/** The average of every run of `size` games in the order played, with a loss as 7. */
export function movingAverage(games: readonly FinishedGame[], size: number): number[] {
  const scores = games
    .toSorted((a, b) => a.finishedAt - b.finishedAt)
    .map(({ status, n }) => (status === 'won' ? n : LOSS_AS_GUESSES))
  return averagesOf(scores, size)
}

/** The average of every `size` numbers that follow each other. */
export function averagesOf(numbers: readonly number[], size: number): number[] {
  const averages: number[] = []
  let sum = 0
  numbers.forEach((number, i) => {
    sum += number - (numbers[i - size] ?? 0)
    if (i >= size - 1) averages.push(sum / size)
  })
  return averages
}

export interface Opening {
  word: string
  times: number
  average: number
}

/** The first words used often enough to judge, best average first. */
export function openings(games: readonly FinishedGame[]): Opening[] {
  const byWord = Map.groupBy(games, ({ guesses }) => guesses[0] ?? '')
  return [...byWord]
    .filter(([, { length }]) => length >= ENOUGH_TO_JUDGE)
    .map(([word, played]) => ({
      word,
      times: played.length,
      average: summarize(played).average ?? 0,
    }))
    .sort((a, b) => a.average - b.average || b.times - a.times)
}

/** Results on answers that have a letter more than once, and on all others. */
export function byRepeatedLetter(games: readonly FinishedGame[]): {
  repeated: Summary
  others: Summary
} {
  const repeats = ({ answer }: FinishedGame) => new Set(answer).size < answer.length
  return {
    repeated: summarize(games.filter(repeats)),
    others: summarize(games.filter((game) => !repeats(game))),
  }
}

/** How many words of the list were still possible after each guess. */
export function wordsLeft(guesses: readonly string[], answer: string, words: WordList): number[] {
  let left = Array.from({ length: words.size }, (_, i) => words.at(i))
  // The owner can add a word that the list does not have.
  if (!words.has(answer)) left.push(answer)
  return guesses.map((guess) => {
    const seen = mark(guess, answer).join()
    left = left.filter((word) => mark(guess, word).join() === seen)
    return left.length
  })
}

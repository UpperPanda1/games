import { answerAt, type FinishedGame, type Pack, statusOf } from '@games/core'
import type { Games } from './games.ts'

/**
 * Every finished game, newest first. The guesses and the word decide, not the saved time,
 * so that all screens agree also after a word was corrected.
 */
export function finishedGames(games: Games, pack: Pack): FinishedGame[] {
  const finished: FinishedGame[] = []
  for (const [no, { guesses, finishedAt }] of games) {
    const answer = answerAt(pack, no)
    if (answer === null) continue
    const status = statusOf(guesses, answer)
    if (status === 'playing') continue
    finished.push({ no, status, n: guesses.length, finishedAt: finishedAt ?? 0, guesses, answer })
  }
  return finished.sort((a, b) => b.finishedAt - a.finishedAt)
}

/** The next unfinished puzzle after `after`, going round at the end. Null when all are done. */
export function nextUnplayed(
  finished: readonly { no: number }[],
  count: number,
  after: number | null,
): number | null {
  const done = new Set(finished.map(({ no }) => no))
  const from = after === null ? count - 1 : after + 1
  for (let i = 0; i < count; i++) {
    const no = (from + i) % count
    if (!done.has(no)) return no
  }
  return null
}

/** An unfinished puzzle by chance, or any when all are done. Not `current`, the one on screen. */
export function randomPuzzle(
  finished: readonly { no: number }[],
  count: number,
  current: number | null = null,
): number {
  const from = Math.floor(Math.random() * count)
  const others = current === null ? finished : [...finished, { no: current }]
  return nextUnplayed(others, count, from) ?? (from === current ? (from + 1) % count : from)
}

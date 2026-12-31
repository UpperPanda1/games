import { answerAt, type FinishedGame, type Pack, statusOf } from '@games/core'
import type { Games } from './games.ts'

/** Every finished game, newest first. A game on a puzzle that is not in the pack is left out. */
export function finishedGames(games: Games, pack: Pack): FinishedGame[] {
  const finished: FinishedGame[] = []
  for (const [no, { guesses, finishedAt }] of games) {
    const answer = answerAt(pack, no)
    if (finishedAt === null || answer === null) continue
    const status = statusOf(guesses, answer)
    // Only possible when a word was corrected after the game.
    if (status === 'playing') continue
    finished.push({ no, status, n: guesses.length, finishedAt })
  }
  return finished.sort((a, b) => b.finishedAt - a.finishedAt)
}

import { MAX_GUESSES, type Mark, mark, statusOf } from '@games/core'
import { SITE_NAME } from '../site.ts'

const SQUARE: Record<Mark, string> = { right: '🟦', near: '🟧', absent: '⬛' }

interface Result {
  no: number
  guesses: readonly string[]
  answer: string
  hard: boolean
  link: string
}

export function shareText({ no, guesses, answer, hard, link }: Result): string {
  const score = statusOf(guesses, answer) === 'won' ? guesses.length : 'X'
  const rows = guesses.map((guess) =>
    mark(guess, answer)
      .map((m) => SQUARE[m])
      .join(''),
  )
  const title = `${SITE_NAME} #${no} ${score}/${MAX_GUESSES}${hard ? ', hard mode' : ''}`
  return [title, ...rows, link].join('\n')
}

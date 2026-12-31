import { MAX_GUESSES, type Mark, mark, statusOf } from '@games/core'
import type { Settings } from '../lib/settings.ts'
import { SITE_NAME } from '../site.ts'
import { PALETTES } from '../ui/palettes.ts'

interface Result {
  no: number
  guesses: readonly string[]
  answer: string
  hard: boolean
  link: string
  palette: Settings['palette']
}

export function shareText({ no, guesses, answer, hard, link, palette }: Result): string {
  const { right, near } = PALETTES[palette]
  const squares: Record<Mark, string> = { right: right.square, near: near.square, absent: '⬛' }
  const score = statusOf(guesses, answer) === 'won' ? guesses.length : 'X'
  const rows = guesses.map((guess) =>
    mark(guess, answer)
      .map((m) => squares[m])
      .join(''),
  )
  const title = `${SITE_NAME} #${no} ${score}/${MAX_GUESSES}${hard ? ', hard mode' : ''}`
  return [title, ...rows, link].join('\n')
}

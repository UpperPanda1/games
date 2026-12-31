import { WORD_LENGTH } from './game.ts'

/**
 * A pack is every answer in number order, joined into one string of five letters each.
 * The letters are shifted so that nobody reads an answer by accident in the network tab.
 * This is a courtesy, not a secret: the browser has to know the answer to play offline.
 */
export interface Pack {
  letters: string
  count: number
}

const A = 97

function shift(text: string, direction: 1 | -1): string {
  let out = ''
  for (let i = 0; i < text.length; i++) {
    const letter = text.charCodeAt(i) - A
    out += String.fromCharCode(((letter + direction * ((i * 7 + 5) % 26) + 26) % 26) + A)
  }
  return out
}

export function encodePack(answers: readonly string[]): string {
  return shift(answers.join(''), 1)
}

export function decodePack(body: string): Pack {
  if (!/^[a-z]*$/.test(body) || body.length % WORD_LENGTH !== 0) throw new Error('Not a pack')
  return { letters: shift(body, -1), count: body.length / WORD_LENGTH }
}

export function answerAt(pack: Pack, no: number): string | null {
  if (!Number.isInteger(no) || no < 0 || no >= pack.count) return null
  return pack.letters.slice(no * WORD_LENGTH, (no + 1) * WORD_LENGTH)
}

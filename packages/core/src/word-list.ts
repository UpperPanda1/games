import { WORD_LENGTH } from './game.ts'

export interface WordList {
  size: number
  at(index: number): string
  has(word: string): boolean
}

const LINE = WORD_LENGTH + 1

/**
 * Reads a sorted text file with one five-letter word per line.
 * Every line is six characters long, so a binary search needs no set and no parsing.
 */
export function createWordList(text: string): WordList {
  const size = Math.floor(text.length / LINE)
  const at = (index: number) => text.slice(index * LINE, index * LINE + WORD_LENGTH)
  return {
    size,
    at,
    has(word) {
      let low = 0
      let high = size - 1
      while (low <= high) {
        const middle = (low + high) >> 1
        const found = at(middle)
        if (found === word) return true
        if (found < word) low = middle + 1
        else high = middle - 1
      }
      return false
    },
  }
}

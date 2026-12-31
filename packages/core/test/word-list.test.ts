import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createWordList } from '../src/word-list.ts'

const file = (name: string) =>
  readFileSync(new URL(`../../../data/words/${name}.txt`, import.meta.url), 'utf8')

describe('createWordList', () => {
  const list = createWordList('aback\ncrane\nslate\nzebra\n')

  it('finds the first, middle and last word', () => {
    for (const word of ['aback', 'crane', 'slate', 'zebra']) expect(list.has(word)).toBe(true)
  })

  it('rejects missing words and parts of two words', () => {
    for (const word of ['aaaaa', 'crank', 'zzzzz', 'crane\n', 'cran', '']) {
      expect(list.has(word)).toBe(false)
    }
  })

  it('reads by position', () => {
    expect(list.size).toBe(4)
    expect(list.at(2)).toBe('slate')
  })

  it('copes with an empty list', () => {
    expect(createWordList('').has('crane')).toBe(false)
  })

  it('agrees with a plain search on the real list', () => {
    const text = file('accepted')
    const real = createWordList(text)
    const all = text.trim().split('\n')
    expect(real.size).toBe(all.length)
    expect(all.every((word) => real.has(word))).toBe(true)
  })
})

import { describe, expect, it } from 'vitest'
import { pickWords } from '../src/pick-words.ts'

const pool = ['cigar', 'rebut', 'sissy', 'cigar', 'humph'].map((answer, no) => ({ answer, no }))
const last = (max: number) => max - 1

describe('pickWords', () => {
  it('never picks a word twice, even under two numbers', () => {
    const words = pickWords(pool, 4, [], last)
    expect(new Set(words.map((w) => w.answer)).size).toBe(4)
  })

  it('skips words already used in this room', () => {
    const words = pickWords(pool, 2, ['cigar', 'humph'], last)
    expect(words.map((w) => w.answer).sort()).toEqual(['rebut', 'sissy'])
  })

  it('uses old words again only when the pool runs out', () => {
    const words = pickWords(pool, 3, ['cigar', 'rebut', 'sissy'], last)
    expect(words).toHaveLength(3)
    expect(words[0]?.answer).toBe('humph')
  })

  it('gives every word the same chance', () => {
    const seen = new Map<string, number>()
    for (let i = 0; i < 4000; i++) {
      const word = pickWords(pool, 1, [], (max) => Math.floor(Math.random() * max))[0]?.answer ?? ''
      seen.set(word, (seen.get(word) ?? 0) + 1)
    }
    for (const count of seen.values()) expect(Math.abs(count - 1000)).toBeLessThan(200)
  })
})

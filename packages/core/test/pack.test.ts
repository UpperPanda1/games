import { describe, expect, it } from 'vitest'
import { answerAt, decodePack, encodePack } from '../src/pack.ts'

const answers = ['crane', 'slate', 'zebra', 'aaaaa']

describe('pack', () => {
  it('survives the round trip', () => {
    const pack = decodePack(encodePack(answers))
    expect(pack.count).toBe(4)
    expect(answers.map((_, no) => answerAt(pack, no))).toEqual(answers)
  })

  it('does not show a word to someone glancing at the network tab', () => {
    const body = encodePack(answers)
    for (const answer of answers) expect(body).not.toContain(answer)
  })

  it('can be cut after any whole word', () => {
    const pack = decodePack(encodePack(answers).slice(0, 10))
    expect(pack.count).toBe(2)
    expect(answerAt(pack, 1)).toBe('slate')
    expect(answerAt(pack, 2)).toBeNull()
  })

  it('refuses text that is not a pack', () => {
    expect(() => decodePack('<html>')).toThrow()
    expect(() => decodePack('abcdefg')).toThrow()
  })
})

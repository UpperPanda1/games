import { describe, expect, it } from 'vitest'
import { keyMarks, type Mark, mark } from '../src/mark.ts'

const LETTER: Record<Mark, string> = { right: 'R', near: 'N', absent: '-' }
const show = (guess: string, answer: string) =>
  mark(guess, answer)
    .map((m) => LETTER[m])
    .join('')

describe('mark', () => {
  it.each([
    ['geese', 'elude', '-N--R'],
    ['allow', 'llama', 'NRN--'],
    ['eerie', 'there', 'N-N-R'],
    ['sassy', 'glass', 'NN-R-'],
    ['crane', 'crane', 'RRRRR'],
    ['fuzzy', 'crane', '-----'],
    ['speed', 'abide', '--N-N'],
    ['speed', 'erase', 'N-NN-'],
    ['speed', 'steal', 'R-R--'],
    ['speed', 'crepe', '-NRN-'],
  ])('%s against %s', (guess, answer, expected) => {
    expect(show(guess, answer)).toBe(expected)
  })
})

describe('keyMarks', () => {
  it('keeps the best thing known about each letter', () => {
    const keys = keyMarks(['eerie', 'there'], [mark('eerie', 'there'), mark('there', 'there')])
    expect(Object.fromEntries(keys)).toEqual({
      e: 'right',
      r: 'right',
      i: 'absent',
      t: 'right',
      h: 'right',
    })
  })

  it('does not lower a letter that was right before', () => {
    const answer = 'crane'
    const keys = keyMarks(['crimp', 'acorn'], [mark('crimp', answer), mark('acorn', answer)])
    expect(keys.get('c')).toBe('right')
    expect(keys.get('a')).toBe('near')
  })
})

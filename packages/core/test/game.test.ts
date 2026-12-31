import { describe, expect, it } from 'vitest'
import { checkGuess, statusOf } from '../src/game.ts'

const words = { has: (w: string) => !w.startsWith('zz') }
const game = (guesses: string[], hard = false, answer = 'crane') => ({ guesses, hard, answer })

describe('statusOf', () => {
  it('follows the guesses', () => {
    expect(statusOf([], 'crane')).toBe('playing')
    expect(statusOf(['slate', 'crane'], 'crane')).toBe('won')
    expect(statusOf(Array(5).fill('slate'), 'crane')).toBe('playing')
    expect(statusOf(Array(6).fill('slate'), 'crane')).toBe('lost')
    expect(statusOf([...Array(5).fill('slate'), 'crane'], 'crane')).toBe('won')
  })
})

describe('checkGuess', () => {
  it('accepts a listed word', () => {
    expect(checkGuess('slate', game([]), words)).toBeNull()
  })

  it('refuses short, odd and unknown words', () => {
    expect(checkGuess('slat', game([]), words)).toEqual({ kind: 'short' })
    expect(checkGuess('sl te', game([]), words)).toEqual({ kind: 'short' })
    expect(checkGuess('zzzzz', game([]), words)).toEqual({ kind: 'unknown' })
  })

  it('always accepts the answer, even one that the list does not know', () => {
    expect(checkGuess('zzebu', game([], false, 'zzebu'), words)).toBeNull()
  })

  it('refuses a guess after the end', () => {
    expect(checkGuess('slate', game(['crane']), words)).toEqual({ kind: 'over' })
  })

  it('allows the same word twice, as it only hurts the player', () => {
    expect(checkGuess('slate', game(['slate']), words)).toBeNull()
  })
})

describe('hard mode', () => {
  it('keeps letters in the right place', () => {
    // slate against crane: a and e are right.
    expect(checkGuess('crown', game(['slate'], true), words)).toEqual({
      kind: 'hard-place',
      letter: 'a',
      place: 3,
    })
    expect(checkGuess('brake', game(['slate'], true), words)).toBeNull()
  })

  it('asks for near letters again', () => {
    // nymph against crane: n is near.
    expect(checkGuess('slate', game(['nymph'], true), words)).toEqual({
      kind: 'hard-letter',
      letter: 'n',
      count: 1,
    })
    expect(checkGuess('stain', game(['nymph'], true), words)).toBeNull()
  })

  it('counts a letter as often as it was shown', () => {
    // eerie against there: e is near once and right once.
    expect(checkGuess('stale', game(['eerie'], true, 'there'), words)).toEqual({
      kind: 'hard-letter',
      letter: 'e',
      count: 2,
    })
    expect(checkGuess('where', game(['eerie'], true, 'there'), words)).toBeNull()
  })

  it('remembers hints from every guess, not only the last', () => {
    // An earlier hint still holds even if a later guess broke it before hard mode checks.
    expect(checkGuess('blaze', game(['nymph', 'slant'], true), words)).toEqual({
      kind: 'hard-place',
      letter: 'n',
      place: 4,
    })
  })

  it('does nothing when it is off', () => {
    expect(checkGuess('crown', game(['slate']), words)).toBeNull()
  })
})

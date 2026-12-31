import { describe, expect, it } from 'vitest'
import { decodeGames, encodeGames, replaces, type SyncedGame, settle } from '../src/index.ts'

const NOW = 1_800_000_000_000
const game = (guesses: string, finishedAt: number | null = null, no = 7): SyncedGame => ({
  no,
  guesses: guesses.split(','),
  hard: false,
  imported: false,
  finishedAt,
})

describe('which of two copies stays', () => {
  /** What is left after both arrive, in either order. */
  const both = (a: SyncedGame, b: SyncedGame) => [replaces(b, a) ? b : a, replaces(a, b) ? a : b]

  it.each([
    ['a finished game beats one in progress', game('crane,zebra', 9), game('slate,crane,mango')],
    ['the earlier finish wins', game('crane,zebra', 5), game('zebra', 6)],
    ['at the same moment, fewer guesses win', game('zebra', 5), game('crane,zebra', 5)],
    ['then the alphabet decides', game('crane,zebra', 5), game('slate,zebra', 5)],
    ['a copy that goes on from the other wins', game('crane,slate'), game('crane')],
  ])('%s, whichever arrives first', (_, winner, loser) => {
    expect(both(winner, loser)).toEqual([winner, winner])
  })

  it('keeps the first of two different games in progress', () => {
    const [a, b] = [game('crane,slate'), game('mango')]
    expect(both(a, b)).toEqual([a, b])
  })

  it('changes nothing for the same copy', () => {
    expect(replaces(game('crane'), game('crane'))).toBe(false)
    expect(replaces(game('crane,zebra', 5), game('crane,zebra', 5))).toBe(false)
  })
})

describe('a game that a browser sends', () => {
  it('gets its state from the guesses, not from what the browser says', () => {
    expect(settle(game('crane', 5), 'zebra', NOW).finishedAt).toBeNull()
    expect(settle(game('crane,zebra'), 'zebra', NOW).finishedAt).toBe(NOW)
    expect(settle(game('crane,crane,crane,crane,crane,crane'), 'zebra', NOW).finishedAt).toBe(NOW)
  })

  it('cannot finish in the future', () => {
    expect(settle(game('zebra', NOW + 9), 'zebra', NOW).finishedAt).toBe(NOW)
    expect(settle(game('zebra', NOW - 9), 'zebra', NOW).finishedAt).toBe(NOW - 9)
  })

  it('ends at the answer, also when the answer was corrected later', () => {
    const settled = settle(game('crane,zebra,mango'), 'zebra', NOW)
    expect(settled.guesses).toEqual(['crane', 'zebra'])
    expect(settled.finishedAt).toBe(NOW)
  })

  it('counts as hard only if every hint was used', () => {
    const hard = (guesses: string) => settle({ ...game(guesses), hard: true }, 'zebra', NOW).hard
    expect(hard('bread,zebra')).toBe(true)
    // "bread" shows b, r, e and a, and "mango" drops three of them.
    expect(hard('bread,mango,zebra')).toBe(false)
  })
})

describe('the format on the wire', () => {
  const games = [
    { ...game('crane,zebra', 5, 1062), hard: true },
    { ...game('slate', null, 3), imported: true },
  ]

  it('comes back as it went', () => {
    expect(decodeGames(encodeGames(games))).toEqual(games)
    expect(decodeGames('')).toEqual([])
  })

  it.each([
    'x 0 5 crane',
    '7 4 5 crane',
    '7 0 5 cran',
    '7 0 5 CRANE',
    '7 0 -5 crane',
    '7 0 5 crane,crane,crane,crane,crane,crane,crane',
    '7 0 5 crane\n',
    '7 0 99999999999999999 crane',
    '7 0 5',
    '7 0 5 crane crane',
  ])('refuses %j as a whole', (text) => {
    expect(decodeGames(text)).toBeNull()
  })
})

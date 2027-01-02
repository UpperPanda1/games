import { describe, expect, it } from 'vitest'
import {
  counts2048,
  decodeKept2048,
  decodeSent2048,
  encodeKept2048,
  encodeSent2048,
  type Kept2048,
  MOST_MOVES_2048,
  move2048,
  replaces2048,
  replay2048,
  type Sent2048,
  settle2048,
} from '../../src/index.ts'

const ID = '00c0ffee12345678'
const NOW = 1_800_000_000_000

/** The moves of a whole game. */
const whole = (() => {
  let position = replay2048(ID, '')
  for (;;) {
    const at = position
    const step = (['l', 'd', 'r', 'u'] as const).map((to) => move2048(ID, at, to)).find(Boolean)
    if (!step) return position.moves
    position = step.position
  }
})()

const sent = (more: Partial<Sent2048> = {}): Sent2048 => ({
  id: ID,
  moves: whole.slice(0, 20),
  left: false,
  imported: false,
  at: 5,
  ...more,
})

describe('a game that a browser sends', () => {
  it('gets its score, tile and state from the moves', () => {
    const { score } = replay2048(ID, whole)
    expect(settle2048(sent({ moves: whole }), NOW)).toMatchObject({
      state: 'over',
      n: whole.length,
      score,
      at: 5,
      moves: '',
    })
  })

  it('keeps its moves only while it is open', () => {
    expect(settle2048(sent(), NOW)).toMatchObject({ state: 'open', moves: whole.slice(0, 20) })
    expect(settle2048(sent({ left: true }), NOW)).toMatchObject({ state: 'left', moves: '', n: 20 })
  })

  it('is over when no move is left, even if the player put it away', () => {
    expect(settle2048(sent({ moves: whole, left: true }), NOW)?.state).toBe('over')
  })

  it('loses everything from the first move that is not possible', () => {
    expect(settle2048(sent({ moves: `${whole}lll` }), NOW)?.n).toBe(whole.length)
    expect(settle2048(sent({ moves: `${'l'.repeat(50)}` }), NOW)?.n).toBeLessThan(50)
  })

  it('cannot have been played in the future, and is nothing without a move', () => {
    expect(settle2048(sent({ at: NOW + 1 }), NOW)?.at).toBe(NOW)
    expect(settle2048(sent({ moves: '' }), NOW)).toBeNull()
  })
})

describe('which of two copies stays', () => {
  const copy = (state: Kept2048['state'], n: number) => ({ state, n })

  it.each([
    ['a longer game', copy('open', 9), copy('open', 8)],
    ['a longer game, also over one that was put away', copy('open', 9), copy('left', 8)],
    ['a longer game that is over', copy('over', 9), copy('open', 8)],
    ['the end of the same game', copy('left', 8), copy('open', 8)],
  ])('%s takes the place of the other', (_, better, other) => {
    expect(replaces2048(better, other)).toBe(true)
    expect(replaces2048(other, better)).toBe(false)
  })

  it('is always the first one that is over, so a second try counts for nothing', () => {
    for (const state of ['open', 'left', 'over'] as const) {
      expect(replaces2048(copy(state, 500), copy('over', 200))).toBe(false)
    }
  })

  it('is the long open game, not an old copy of it that ended early', () => {
    expect(replaces2048(copy('over', 320), copy('open', 2000))).toBe(false)
  })

  it('does not change for the same copy', () => {
    expect(replaces2048(copy('open', 8), copy('open', 8))).toBe(false)
  })
})

describe('the text between browser and server', () => {
  it('holds every game that is sent', () => {
    const games = [sent(), sent({ id: 'f'.repeat(16), left: true, imported: true, at: 0 })]
    expect(decodeSent2048(encodeSent2048(games))).toEqual(games)
    expect(decodeSent2048('')).toEqual([])
  })

  it('holds every game that comes back', () => {
    const games = [sent(), sent({ moves: whole }), sent({ left: true, imported: true })].flatMap(
      (game) => settle2048(game, NOW) ?? [],
    )
    expect(games).toHaveLength(3)
    expect(decodeKept2048(encodeKept2048(games))).toEqual(games)
  })

  it.each([
    'x',
    `${ID} 0 5`,
    `${ID} 4 5 lrud`,
    `${ID.toUpperCase()} 0 5 lrud`,
    `${ID}0 0 5 lrud`,
    `${ID} 0 5 lrux`,
    `${ID} 0 -5 lrud`,
    `${ID} 0 5 ${'l'.repeat(MOST_MOVES_2048 + 1)}`,
    `${ID} 0 5 lrud\n`,
  ])('is refused when it is damaged: %.40s', (text) => {
    expect(decodeSent2048(text)).toBeNull()
  })

  it.each(['x', `${ID} 3 0 5 0 2 5 `, `${ID} 1 0 5 0 2 5 lrud`, `${ID} 0 0 5 0 2 5 `])(
    'is refused from the server too: %s',
    (text) => expect(decodeKept2048(text)).toBeNull(),
  )
})

describe('what counts', () => {
  it('is a game to the end, or one that was put away with a tile of 128 or more', () => {
    expect(counts2048({ state: 'over', top: 5 })).toBe(true)
    expect(counts2048({ state: 'left', top: 7 })).toBe(true)
    expect(counts2048({ state: 'left', top: 6 })).toBe(false)
    expect(counts2048({ state: 'open', top: 11 })).toBe(false)
  })
})

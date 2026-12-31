import { describe, expect, it } from 'vitest'
import { roomPoints, soloPoints, summarize } from '../src/score.ts'

describe('soloPoints', () => {
  it('gives 6 for one guess down to 1 for six, and 0 for a loss', () => {
    expect([1, 2, 3, 4, 5, 6].map((n) => soloPoints('won', n))).toEqual([6, 5, 4, 3, 2, 1])
    expect(soloPoints('lost', 6)).toBe(0)
    expect(soloPoints('playing', 3)).toBe(0)
  })
})

describe('roomPoints', () => {
  it('adds up to 99 for time left', () => {
    expect(roomPoints(3, 0, 180_000)).toBe(400)
    expect(roomPoints(4, 180_000, 180_000)).toBe(399)
    expect(roomPoints(6, 90_000, 180_000)).toBe(149)
  })

  it('never lets speed beat one guess fewer', () => {
    for (let g = 1; g < 6; g++) {
      expect(roomPoints(g, 0, 60_000)).toBeGreaterThan(roomPoints(g + 1, 60_000, 60_000))
    }
  })

  it('stays in range when the clock is a little off', () => {
    expect(roomPoints(2, -50, 60_000)).toBe(500)
    expect(roomPoints(2, 60_050, 60_000)).toBe(599)
  })
})

describe('summarize', () => {
  it('counts finished games only, with a loss as 7', () => {
    expect(
      summarize([
        { status: 'won', n: 3 },
        { status: 'won', n: 4 },
        { status: 'lost', n: 6 },
        { status: 'playing', n: 2 },
      ]),
    ).toEqual({ played: 3, won: 2, average: 14 / 3, spread: [0, 0, 1, 1, 0, 0] })
  })

  it('has no average before the first finished game', () => {
    expect(summarize([])).toEqual({ played: 0, won: 0, average: null, spread: [0, 0, 0, 0, 0, 0] })
  })
})

import { describe, expect, it } from 'vitest'
import { byRepeatedLetter, movingAverage, openings, wordsLeft } from '../src/analysis.ts'
import type { FinishedGame } from '../src/stats.ts'
import { createWordList } from '../src/word-list.ts'

const game = (finishedAt: number, guesses: string[], answer = 'crane'): FinishedGame => ({
  no: finishedAt,
  status: guesses.at(-1) === answer ? 'won' : 'lost',
  n: guesses.length,
  finishedAt,
  guesses,
  answer,
})
const solved = (finishedAt: number, n: number) =>
  game(finishedAt, [...Array<string>(n - 1).fill('slate'), 'crane'])
const missed = (finishedAt: number) => game(finishedAt, Array<string>(6).fill('slate'))

describe('movingAverage', () => {
  it('needs a whole window of games', () => {
    expect(movingAverage([], 3)).toEqual([])
    expect(movingAverage([solved(1, 3), solved(2, 3)], 3)).toEqual([])
    expect(movingAverage([solved(1, 2), solved(2, 3), solved(3, 4)], 3)).toEqual([3])
  })

  it('moves on by one game at a time, in the order played, with a loss as 7', () => {
    const games = [missed(4), solved(2, 3), solved(3, 5), solved(1, 1)]
    expect(movingAverage(games, 2)).toEqual([2, 4, 6])
  })

  it('agrees with a plain recount over many games', () => {
    const games = Array.from({ length: 2000 }, (_, i) =>
      i % 9 === 0 ? missed(i) : solved(i, 1 + ((i * 7) % 6)),
    )
    const scores = games.map(({ status, n }) => (status === 'won' ? n : 7))
    const averages = movingAverage(games, 30)
    expect(averages).toHaveLength(1971)
    averages.forEach((average, i) => {
      const window = scores.slice(i, i + 30)
      expect(average).toBe(window.reduce((sum, score) => sum + score, 0) / 30)
    })
  })
})

describe('openings', () => {
  it('leaves out a word that opened too few games to judge', () => {
    const games = [1, 2, 3, 4].map((at) => solved(at, 4))
    expect(openings(games)).toEqual([])
    expect(openings([...games, solved(5, 2)])).toEqual([{ word: 'slate', times: 5, average: 3.6 }])
  })

  it('puts the best word first, and of equals the one used more', () => {
    const with5 = (word: string, n: number, times = 5) =>
      Array.from({ length: times }, (_, i) =>
        game(i, [word, ...Array<string>(n - 2).fill('pious'), 'crane']),
      )
    const games = [...with5('adieu', 4), ...with5('raise', 3), ...with5('stare', 4, 6)]
    expect(openings(games).map(({ word }) => word)).toEqual(['raise', 'stare', 'adieu'])
  })
})

describe('byRepeatedLetter', () => {
  it('splits the games by the answer, not by the guesses', () => {
    const { repeated, others } = byRepeatedLetter([
      game(1, ['geese', 'crane']),
      game(2, ['crane', 'slate', 'geese'], 'geese'),
      game(3, Array<string>(6).fill('crane'), 'hello'),
    ])
    expect(others).toMatchObject({ played: 1, won: 1, average: 2 })
    expect(repeated).toMatchObject({ played: 2, won: 1, average: 5 })
  })
})

describe('wordsLeft', () => {
  const words = createWordList('crane\ncrate\ngrate\nirate\nplate\nslate\n')

  it('counts the words that fit every mark so far', () => {
    // After slate: a, t and e in place leave grate, irate and crate. Then grate takes one away.
    expect(wordsLeft(['slate', 'grate', 'crate'], 'crate', words)).toEqual([3, 2, 1])
  })

  it('counts an answer that the list does not have', () => {
    expect(wordsLeft(['slate', 'brace'], 'brace', words)).toEqual([2, 1])
  })

  it('does not count the same hint twice', () => {
    expect(wordsLeft(['slate', 'slate'], 'crate', words)).toEqual([3, 3])
    expect(wordsLeft([], 'crate', words)).toEqual([])
  })
})

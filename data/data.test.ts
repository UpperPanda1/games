import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createWordList, dayOf, OLDER_ANSWERS } from '../packages/core/src/index.ts'
import { readPuzzles } from './scripts/puzzles.ts'

const text = (name: string) => readFileSync(new URL(`words/${name}.txt`, import.meta.url), 'utf8')
const lines = (name: string) => text(name).trimEnd().split('\n')
const listed = (name: string) =>
  lines(name)
    .filter((line) => !line.startsWith('#'))
    .flatMap((line) => line.split(' '))

const accepted = createWordList(text('accepted'))

describe('puzzles.csv', () => {
  const puzzles = readPuzzles()

  it('has every number and date without a gap', () => {
    puzzles.forEach((puzzle, i) => {
      expect(puzzle.no).toBe(i)
      expect(puzzle.day).toBe(dayOf(i))
    })
    expect(puzzles.length).toBeGreaterThanOrEqual(2020)
  })

  it('has five plain letters in every answer', () => {
    for (const { answer, older } of puzzles) {
      expect(answer).toMatch(/^[a-z]{5}$/)
      expect(older ?? 'crane').toMatch(/^[a-z]{5}$/)
    }
  })

  it('holds four days with two answers and no repeat before number 1689', () => {
    expect(puzzles.filter((p) => p.older).map((p) => p.no)).toEqual([241, 284, 324, 325])
    const seen = new Set<string>()
    const firstRepeat = puzzles.find((p) => seen.size === seen.add(p.answer).size)
    expect(firstRepeat?.no).toBe(1689)
  })

  it('agrees with the note that players see on two-answer days', () => {
    const older = puzzles.flatMap(({ no, older }) => (older ? [[no, older]] : []))
    expect([...OLDER_ANSWERS]).toEqual(older)
  })

  it('has only answers that the game accepts', () => {
    const missing = puzzles
      .flatMap((p) => [p.answer, p.older ?? p.answer])
      .filter((w) => !accepted.has(w))
    expect(missing).toEqual([])
  })
})

describe('word lists', () => {
  const levels = ['easy', 'normal', 'spicy']

  it.each(['accepted', ...levels])('%s is sorted, unique and five letters a line', (name) => {
    const words = lines(name)
    expect(words).toEqual([...new Set(words)].sort())
    expect(words.filter((word) => !/^[a-z]{5}$/.test(word))).toEqual([])
    expect(text(name)).toHaveLength(words.length * 6)
  })

  it('puts each room word in one level, and none from the blocked list', () => {
    const rooms = levels.flatMap(lines)
    expect(new Set(rooms).size).toBe(rooms.length)
    const blocked = new Set(listed('blocked'))
    expect(rooms.filter((word) => blocked.has(word))).toEqual([])
    expect(rooms.filter((word) => !accepted.has(word))).toEqual([])
    expect(lines('easy').length).toBeGreaterThan(200)
  })

  it('accepts popular first guesses', () => {
    expect(listed('openers').filter((word) => !accepted.has(word))).toEqual([])
  })
})

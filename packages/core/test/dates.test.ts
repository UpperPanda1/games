import { describe, expect, it } from 'vitest'
import { begunCount, dayOf, endedCount, findPuzzles, numberOf } from '../src/dates.ts'

describe('puzzle dates', () => {
  it.each([
    [0, '2021-06-19'],
    [241, '2022-02-15'],
    [1062, '2024-05-16'],
    [1689, '2026-02-02'],
    [2020, '2026-12-30'],
  ])('#%i is %s', (no, day) => {
    expect(dayOf(no)).toBe(day)
    expect(numberOf(day)).toBe(no)
  })

  it('refuses dates that do not exist or come before the first puzzle', () => {
    expect(numberOf('2023-02-29')).toBeNull()
    expect(numberOf('2021-06-18')).toBeNull()
    expect(numberOf('hello')).toBeNull()
  })
})

describe('endedCount', () => {
  const at = (iso: string) => endedCount(Date.parse(iso))

  it('counts a day from 12:00 UTC on the next day', () => {
    expect(at('2021-06-20T11:59:59.999Z')).toBe(0)
    expect(at('2021-06-20T12:00:00Z')).toBe(1)
    expect(at('2026-12-31T11:59:59Z')).toBe(2020)
    expect(at('2026-12-31T12:00:00Z')).toBe(2021)
  })

  it('is never negative', () => {
    expect(at('2020-01-01T00:00:00Z')).toBe(0)
  })
})

describe('begunCount', () => {
  it('counts a day once it starts in the first time zone', () => {
    expect(begunCount(Date.parse('2026-12-30T09:59:59Z'))).toBe(2021)
    expect(begunCount(Date.parse('2026-12-30T10:00:00Z'))).toBe(2022)
  })
})

describe('findPuzzles', () => {
  const find = (text: string) => findPuzzles(text, { count: 2020, today: '2026-12-31' })

  it.each([
    ['1062', 1062],
    ['#1062', 1062],
    [' 0 ', 0],
    ['2024-05-16', 1062],
    ['16 May 2024', 1062],
    ['16th may, 2024', 1062],
    ['May 16 2024', 1062],
    ['16/05/2024', 1062],
    ['05/16/2024', 1062],
    ['16.5.2024', 1062],
  ])('finds %s', (text, no) => {
    expect(find(text)).toEqual([no])
  })

  it('offers both when day and month could be swapped', () => {
    expect(find('05/06/2023')).toEqual([numberOf('2023-06-05'), numberOf('2023-05-06')])
    expect(find('06/06/2023')).toEqual([numberOf('2023-06-06')])
  })

  it('understands today and yesterday, but only once they are there', () => {
    expect(findPuzzles('Today', { count: 2022, today: '2026-12-31' })).toEqual([2021])
    expect(findPuzzles('today', { count: 2021, today: '2026-12-31' })).toEqual([])
    expect(findPuzzles('yesterday', { count: 2021, today: '2026-12-31' })).toEqual([2020])
    expect(find('yesterday')).toEqual([])
  })

  it('finds nothing for unopened, impossible or unclear text', () => {
    for (const text of [
      '',
      '2020',
      '99999',
      '2021-06-18',
      '31 Feb 2024',
      '40/40/2024',
      'crane',
      'may',
    ]) {
      expect(find(text)).toEqual([])
    }
  })
})

import { describe, expect, it } from 'vitest'
import { addDays, readDated, readNumbered, type Site } from './scripts/public-lists.ts'

/** A site that has every day before `count`, and the rules of `/api/admin/puzzles`. */
function site(count: number, { ended = count, begun = count + 9, unlisted = '' } = {}) {
  const added: string[] = []
  const overview = () => ({ next: { no: count }, due: Math.max(0, ended - count) })
  const api: Site = {
    overview: async () => overview(),
    add: async (no, answer) => {
      if (no !== count) return { refused: 'out_of_order' }
      if (no >= begun) return { refused: 'too_early' }
      if (answer === unlisted) return { refused: 'confirm' }
      added.push(`${no} ${answer}`)
      count++
      return overview()
    },
  }
  return { added, api }
}
const list = (words: Record<number, string>) =>
  new Map(Object.entries(words).map(([no, word]) => [Number(no), word]))

describe('reading the public lists', () => {
  it('goes by the date of each line, and skips what is no day', () => {
    const text = `2026-12-30 MANGO\n\n2026-12-31 tulip\nhello\n2026-13-01 OTTER\n2027-01-01 TOOLONG\n`
    expect([...readDated(text)]).toEqual([
      [2020, 'mango'],
      [2021, 'tulip'],
    ])
  })

  it('takes a number only with the date that belongs to it', () => {
    const answers = {
      2020: { date: '2026-12-30', answer: 'MANGO' },
      2021: { date: '2026-12-30', answer: 'TULIP' },
      2022: { date: '2027-01-01', answer: 'OT' },
      2023: null,
    }
    expect([...readNumbered(JSON.stringify({ answers }))]).toEqual([[2020, 'mango']])
  })

  it('skips what is broken and keeps the rest, or one bad line would stop the job', () => {
    const answers = {
      abc: { date: '2026-12-29', answer: 'OTTER' },
      '-1e9': { date: 7, answer: 'OTTER' },
      2019: { date: '2026-12-29', answer: { toString: 1 } },
      2020: { date: '2026-12-30', answer: 'MANGO' },
    }
    expect([...readNumbered(JSON.stringify({ answers }))]).toEqual([[2020, 'mango']])
  })

  it.each(['', 'not json', '{}', '[]', 'null', '{"answers":7}'])('finds nothing in %j', (text) => {
    expect(readNumbered(text).size).toBe(0)
  })
})

describe('adding days', () => {
  it('takes each day from whichever list has it', async () => {
    const { added, api } = site(10, { ended: 13 })
    const lists = [list({ 10: 'mango', 12: 'otter' }), list({ 11: 'tulip', 12: 'otter' })]
    expect(await addDays(lists, api)).toEqual({ added: [10, 11, 12], problem: null })
    expect(added).toEqual(['10 mango', '11 tulip', '12 otter'])
  })

  it('is content when nothing is new', async () => {
    const { api } = site(10)
    expect(await addDays([list({ 9: 'mango' }), list({})], api)).toEqual({
      added: [],
      problem: null,
    })
  })

  it('reports a day that has ended and that no list has, and adds none after it', async () => {
    const { added, api } = site(10, { ended: 11 })
    const { problem } = await addDays([list({ 11: 'mango' }), list({})], api)
    expect(problem).toMatch(/#10/)
    expect(added).toEqual([])
  })

  it('stops where the lists differ, without the words in the message', async () => {
    const { added, api } = site(10, { ended: 12 })
    const lists = [list({ 10: 'mango', 11: 'tulip' }), list({ 10: 'mango', 11: 'otter' })]
    const { problem } = await addDays(lists, api)
    expect(added).toEqual(['10 mango'])
    expect(problem).toMatch(/differ.*#11/)
    expect(problem).not.toMatch(/tulip|otter/)
  })

  it('reports a day added lately that the other list now has differently', async () => {
    const lists = [list({ 9: 'mango', 10: 'tulip' }), list({ 9: 'otter' })]
    const { added, api } = site(10)
    expect((await addDays(lists, api)).problem).toMatch(/differ.*#9/)
    expect(added).toEqual(['10 tulip'])
    // After some days it is settled, or one old mistake would be reported for ever.
    expect((await addDays(lists, site(13).api)).problem).toBeNull()
  })

  it('reports a missing day also while the lists differ on another one', async () => {
    const lists = [list({ 9: 'mango' }), list({ 9: 'otter' })]
    const { problem } = await addDays(lists, site(10, { ended: 11 }).api)
    expect(problem).toMatch(/differ on #9\. #10 has ended/)
  })

  it('waits for a day that has not begun', async () => {
    const { api } = site(10, { begun: 10 })
    expect((await addDays([list({ 10: 'mango' })], api)).problem).toBeNull()
  })

  it('leaves an unusual word to the owner', async () => {
    const { api } = site(10, { unlisted: 'mango' })
    const { problem } = await addDays([list({ 10: 'mango' })], api)
    expect(problem).toMatch(/#10.*\/admin/)
    expect(problem).not.toMatch(/mango/)
  })

  it('reports any other refusal', async () => {
    const api: Site = {
      overview: async () => ({ next: { no: 10 }, due: 0 }),
      add: async () => ({ refused: 'slow_down' }),
    }
    expect((await addDays([list({ 10: 'mango' })], api)).problem).toMatch(/slow_down/)
  })
})

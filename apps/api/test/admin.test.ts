import { env, exports } from 'cloudflare:workers'
import { type AdminOverview, answerAt, decodePack } from '@games/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { app } from '../src/index.ts'
import { rebuildPack } from '../src/packs.ts'

const ORIGIN = 'https://games.test'
const KEY = 'a-key-that-only-tests-use'

function call(method: string, path: string, body?: unknown, key: string | null = KEY) {
  const headers = new Headers({ origin: ORIGIN, 'cf-connecting-ip': crypto.randomUUID() })
  if (key !== null) headers.set('authorization', `Bearer ${key}`)
  const init: RequestInit = { method, headers }
  if (body !== undefined) {
    headers.set('content-type', 'application/json')
    init.body = JSON.stringify(body)
  }
  return exports.default.fetch(new Request(`${ORIGIN}/api${path}`, init))
}
const overview = async () => (await call('GET', '/admin')).json<AdminOverview>()
const errorOf = async (response: Response) =>
  (await response.json<{ error: { code: string } }>()).error.code
const pack = async () => decodePack(await (await call('GET', '/packs/past')).text())

/** The test database holds #0 to #9, up to June 28, 2021. */
beforeEach(() => vi.useFakeTimers({ now: Date.parse('2021-07-01T13:00:00Z'), toFake: ['Date'] }))
afterEach(async () => {
  vi.useRealTimers()
  await env.DB.batch([
    env.DB.prepare('DELETE FROM puzzles WHERE no > 9'),
    env.DB.prepare("UPDATE puzzles SET answer = 'mango' WHERE no = 1"),
    rebuildPack(env.DB, 'past'),
    env.DB.prepare('UPDATE packs SET enabled = 1'),
    env.DB.prepare('DELETE FROM reports'),
  ])
})

describe('who gets in', () => {
  it.each([
    ['GET', '/admin'],
    ['POST', '/admin/puzzles'],
    ['POST', '/admin/pack'],
    ['DELETE', '/admin/reports/1'],
  ])('%s %s needs the key', async (method, path) => {
    for (const key of [null, '', 'wrong', `${KEY}x`]) {
      const response = await call(method, path, method === 'POST' ? {} : undefined, key)
      expect(response.status).toBe(401)
      expect(await errorOf(response)).toBe('wrong_key')
    }
  })

  it.each([undefined, '', 'short'])('does not exist when the secret is %j', async (ADMIN_KEY) => {
    const request = new Request(`${ORIGIN}/api/admin`, {
      headers: { authorization: `Bearer ${ADMIN_KEY}` },
    })
    const { ADMIN_KEY: _, ...rest } = env
    const without = ADMIN_KEY === undefined ? rest : { ...rest, ADMIN_KEY }
    expect((await app.fetch(request, without)).status).toBe(404)
  })

  it('slows down someone who tries many keys', async () => {
    const statuses: number[] = []
    for (let i = 0; i < 32; i++) {
      const headers = { authorization: `Bearer ${i}`, 'cf-connecting-ip': '203.0.113.77' }
      const request = new Request(`${ORIGIN}/api/admin`, { headers })
      statuses.push((await exports.default.fetch(request)).status)
    }
    expect(statuses.slice(0, 30)).toEqual(Array(30).fill(401))
    expect(statuses.slice(30)).toEqual([429, 429])
  })
})

describe('adding days', () => {
  it('shows which day comes next and how many are missing', async () => {
    // June 30 ended everywhere at 12:00 UTC today, so #10 and #11 are due.
    expect(await overview()).toEqual({
      enabled: true,
      count: 10,
      next: { no: 10, day: '2021-06-29' },
      due: 2,
      reports: [],
    })
  })

  it('adds the next day, and players get it', async () => {
    const response = await call('POST', '/admin/puzzles', {
      no: 10,
      answer: 'Waltz',
      again: 'waltz ',
    })
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ count: 11, due: 1, next: { no: 11 } })
    expect(answerAt(await pack(), 10)).toBe('waltz')
  })

  it.each([
    ['two different words', { answer: 'waltz', again: 'walts' }, 'not_the_same'],
    ['a word of another length', { answer: 'walk', again: 'walk' }, 'bad_request'],
    ['other letters', { answer: 'caf\u00e9s', again: 'caf\u00e9s' }, 'bad_request'],
  ])('refuses %s', async (_, words, code) => {
    const response = await call('POST', '/admin/puzzles', { no: 10, ...words })
    expect(await errorOf(response)).toBe(code)
    expect((await overview()).count).toBe(10)
  })

  it('refuses to skip a day, or to add one that has not begun', async () => {
    const add = (no: number) =>
      call('POST', '/admin/puzzles', { no, answer: 'waltz', again: 'waltz' })
    expect(await errorOf(await add(11))).toBe('out_of_order')
    vi.setSystemTime(Date.parse('2021-06-28T09:59:59Z'))
    expect(await errorOf(await add(10))).toBe('too_early')
    // June 29 has begun in the first time zone, at UTC+14.
    vi.setSystemTime(Date.parse('2021-06-28T10:00:00Z'))
    expect((await add(10)).status).toBe(200)
    expect((await pack()).count).toBe(11)
  })

  it('asks before it takes an unlisted word or changes a day', async () => {
    const odd = { no: 10, answer: 'zzebu', again: 'zzebu' }
    expect(await errorOf(await call('POST', '/admin/puzzles', odd))).toBe('confirm')
    expect((await call('POST', '/admin/puzzles', { ...odd, confirm: true })).status).toBe(200)

    const change = { no: 1, answer: 'melon', again: 'melon' }
    expect(await errorOf(await call('POST', '/admin/puzzles', change))).toBe('confirm')
    expect((await call('POST', '/admin/puzzles', { ...change, confirm: true })).status).toBe(200)
    expect(answerAt(await pack(), 1)).toBe('melon')
  })

  it('names both doubts at once, because one yes answers them all', async () => {
    const change = { no: 1, answer: 'qqzzx', again: 'qqzzx' }
    const response = await call('POST', '/admin/puzzles', change)
    const { error } = await response.json<{ error: { message: string } }>()
    expect(error.message).toMatch(/#1 already has a word.*QQZZX is not in the word list/)
  })
})

describe('the off switch', () => {
  it('withdraws the pack and brings it back', async () => {
    expect(await (await call('POST', '/admin/pack', { enabled: false })).json()).toMatchObject({
      enabled: false,
    })
    expect((await call('GET', '/packs/past')).status).toBe(404)
    const room = { words: 'past', rounds: 3, seconds: 180, hard: false }
    const refused = await call('POST', '/rooms', room)
    expect(refused.status).toBe(409)
    expect(await errorOf(refused)).toBe('pack_off')
    expect((await call('POST', '/rooms', { ...room, words: 'easy' })).status).toBe(201)
    await call('POST', '/admin/pack', { enabled: true })
    expect((await pack()).count).toBe(10)
  })
})

describe('reports', () => {
  const send = (body: unknown, headers: Record<string, string> = {}) =>
    exports.default.fetch(
      new Request(`${ORIGIN}/api/reports`, {
        method: 'POST',
        headers: { origin: ORIGIN, 'cf-connecting-ip': crypto.randomUUID(), ...headers },
        body: JSON.stringify(body),
      }),
    )

  it('reach the owner, newest first, until they are removed', async () => {
    expect((await send({ page: '/play/past/3', text: ' The word is wrong ' })).status).toBe(201)
    await send({ page: '/about', text: 'Hello' })
    const { reports } = await overview()
    expect(reports.map(({ page, text }) => [page, text])).toEqual([
      ['/about', 'Hello'],
      ['/play/past/3', 'The word is wrong'],
    ])
    const gone = await call('DELETE', `/admin/reports/${reports[0]?.id}`)
    expect((await gone.json<AdminOverview>()).reports).toHaveLength(1)
  })

  it.each([
    ['nothing', null],
    ['no text', { page: '/', text: '  ' }],
    ['too much text', { page: '/', text: 'x'.repeat(1001) }],
  ])('refuse %s', async (_, body) => {
    expect((await send(body)).status).toBe(400)
  })

  it('refuse other sites, and floods from one address', async () => {
    const report = { page: '/', text: 'Hi' }
    expect((await send(report, { origin: 'https://evil.test' })).status).toBe(403)
    const statuses: number[] = []
    for (let i = 0; i < 6; i++) {
      statuses.push((await send(report, { 'cf-connecting-ip': '203.0.113.5' })).status)
    }
    expect(statuses).toEqual([201, 201, 201, 429, 429, 429])
  })

  it('stop when 200 are waiting', async () => {
    await env.DB.prepare(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 200)
       INSERT INTO reports (sent_at, page, text) SELECT i, '/', 'x' FROM n`,
    ).run()
    expect((await send({ page: '/', text: 'One more' })).status).toBe(503)
    expect((await overview()).reports).toHaveLength(200)
  })

  it('can be removed all at once, except one that came in since', async () => {
    await send({ page: '/', text: 'One' })
    await send({ page: '/', text: 'Two' })
    const seen = (await overview()).reports[0]?.id
    await send({ page: '/', text: 'Three' })
    const left = await call('DELETE', `/admin/reports?upTo=${seen}`)
    const { reports } = await left.json<AdminOverview>()
    expect(reports.map(({ text }) => text)).toEqual(['Three'])
    expect((await call('DELETE', '/admin/reports')).status).toBe(400)
  })
})

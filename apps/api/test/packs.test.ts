import { env, exports } from 'cloudflare:workers'
import { answerAt, decodePack } from '@games/core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { rebuildPack } from '../src/packs.ts'
import { WORDS } from './setup.ts'

const get = (path: string, headers?: Record<string, string>) =>
  exports.default.fetch(new Request(`https://games.test${path}`, headers ? { headers } : {}))

afterEach(async () => {
  vi.useRealTimers()
  await env.DB.exec('UPDATE packs SET enabled = 1')
})

describe('GET /api/packs/past', () => {
  it('returns every open puzzle in order', async () => {
    const response = await get('/api/packs/past')
    expect(response.status).toBe(200)
    const pack = decodePack(await response.text())
    expect(WORDS.map((_, no) => answerAt(pack, no))).toEqual(WORDS)
  })

  it('holds back a day until it has ended everywhere', async () => {
    vi.useFakeTimers({ now: Date.parse('2021-06-23T11:59:59Z'), toFake: ['Date'] })
    expect(decodePack(await (await get('/api/packs/past')).text()).count).toBe(3)
    vi.setSystemTime(Date.parse('2021-06-23T12:00:00Z'))
    expect(decodePack(await (await get('/api/packs/past')).text()).count).toBe(4)
  })

  it('answers "not changed" to a browser that has the latest', async () => {
    const etag = (await get('/api/packs/past')).headers.get('etag') ?? ''
    const again = await get('/api/packs/past', { 'if-none-match': etag })
    expect(again.status).toBe(304)
    expect(await again.text()).toBe('')

    // Rebuilding without a change keeps the copy that browsers already have.
    await rebuildPack(env.DB, 'past').run()
    expect((await get('/api/packs/past', { 'if-none-match': etag })).status).toBe(304)

    await env.DB.exec("UPDATE puzzles SET answer = 'melon' WHERE no = 1")
    await rebuildPack(env.DB, 'past').run()
    expect((await get('/api/packs/past', { 'if-none-match': etag })).status).toBe(200)
    await env.DB.exec("UPDATE puzzles SET answer = 'mango' WHERE no = 1")
    await rebuildPack(env.DB, 'past').run()
  })

  it('can be switched off', async () => {
    await env.DB.exec('UPDATE packs SET enabled = 0')
    const response = await get('/api/packs/past')
    expect(response.status).toBe(404)
    expect(await response.json()).toMatchObject({ error: { code: 'pack_off' } })
    expect(response.headers.get('cache-control')).toBe('no-store')
  })

  it('does not know other packs', async () => {
    expect((await get('/api/packs/nope')).status).toBe(404)
  })

  it('refuses to publish a pack with a missing number', async () => {
    await env.DB.exec(
      "INSERT INTO puzzles (pack, no, day, answer) VALUES ('past', 12, '2021-08-01', 'waltz')",
    )
    await expect(rebuildPack(env.DB, 'past').run()).rejects.toThrow()
    await env.DB.exec('DELETE FROM puzzles WHERE no = 12')
    expect(decodePack(await (await get('/api/packs/past')).text()).count).toBe(10)
  })
})

describe('other addresses under /api', () => {
  it('get a plain error, not a page', async () => {
    const response = await get('/api/nope')
    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({ error: { code: 'not_found', message: 'Not found' } })
  })
})

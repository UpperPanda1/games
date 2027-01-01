import { env } from 'cloudflare:workers'
import {
  type AdminOverview,
  decodeGames,
  encodeGames,
  replaces,
  type SyncedGame,
} from '@games/core'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { exchange, READ_GAMES } from '../src/sync.ts'
import { Browser, stubServices } from './browser.ts'

/** The test puzzles: #0 zebra, #1 mango, #2 tulip, up to #9. */
const game = (no: number, guesses: string, finishedAt: number | null = null): SyncedGame => ({
  no,
  guesses: guesses.split(','),
  hard: false,
  imported: false,
  finishedAt,
})

let ana: Browser
beforeAll(async () => {
  stubServices()
  ana = new Browser()
  await ana.signUp('ana')
}, 60_000)
beforeEach(async () => {
  stubServices()
  await env.DB.prepare('DELETE FROM results').run()
})
afterAll(async () => {
  vi.unstubAllGlobals()
  await env.DB.prepare('DELETE FROM user').run()
})

async function sync(browser: Browser, since: number, games: SyncedGame[] = []) {
  const response = await browser.sync(since, encodeGames(games))
  expect(response.status).toBe(200)
  const answer = await response.json<{ rev: number; games: string }>()
  return { rev: answer.rev, games: decodeGames(answer.games) }
}

describe('the games of a day', () => {
  it('are limited for one account, so that one script cannot use up the writes', async () => {
    await sync(ana, 0, [game(0, 'zebra', 5), game(1, 'mango', 5)])
    expect(await env.DB.prepare("SELECT n FROM counts WHERE what LIKE 'games %'").first('n')).toBe(
      2,
    )
    await env.DB.prepare("UPDATE counts SET n = 5000 WHERE what LIKE 'games %'").run()
    const response = await ana.sync(0, encodeGames([game(2, 'tulip', 5)]))
    expect([response.status, await ana.errorOf(response)]).toEqual([429, 'slow_down'])
    // Asking for what is new still works.
    expect((await sync(ana, 0)).games).toHaveLength(2)
    await env.DB.prepare('DELETE FROM counts').run()
  })
})

describe('two devices with one account', () => {
  it('get what the other one played, and only that', async () => {
    const first = await sync(ana, 0, [game(0, 'crane,zebra', 5), game(1, 'slate')])
    expect(first).toEqual({ rev: 1, games: [game(0, 'crane,zebra', 5), game(1, 'slate')] })
    expect(await sync(ana, 0)).toEqual(first)
    expect(await sync(ana, first.rev)).toEqual({ rev: 1, games: [] })

    const second = await sync(ana, first.rev, [game(1, 'slate,mango', 7)])
    expect(second).toEqual({ rev: 2, games: [game(1, 'slate,mango', 7)] })
    expect((await sync(ana, first.rev)).games).toEqual([game(1, 'slate,mango', 7)])
  })

  it('hear about the copy that stays, also when it is old news', async () => {
    const { rev } = await sync(ana, 0, [game(1, 'mango', 5)])
    const late = await sync(ana, rev, [game(1, 'crane,mango', 9)])
    expect(late).toEqual({ rev, games: [game(1, 'mango', 5)] })
  })

  it('read only what is new, however many games there are', async () => {
    const id = (await ana.me()).account?.id ?? ''
    await env.DB.prepare(
      `INSERT INTO results
       SELECT ?1, 'past', key, 'won', 'x', 1, 0, 0, 1, 1, key + 1 FROM json_each(?2)`,
    )
      .bind(id, JSON.stringify(Array(500).fill(0)))
      .run()
    const read = env.DB.prepare(READ_GAMES).bind(id, 'past', 499, '[[3]]')
    const { results, meta } = await read.all<{ rev: number; games: string }>()
    expect(results[0]?.games.split('\n')).toHaveLength(2)
    expect(meta.rows_read).toBeLessThan(20)
  })

  it('save a puzzle of a day that is still going on', async () => {
    const id = (await ana.me()).account?.id ?? ''
    // #9 is June 28, 2021.
    const now = Date.parse('2021-06-28T09:00:00Z')
    vi.useFakeTimers({ now, toFake: ['Date'] })
    try {
      const { games } = await exchange(env.DB, id, 'past', 0, [game(9, 'uncle', now)])
      expect(decodeGames(games)).toEqual([game(9, 'uncle', now)])
    } finally {
      vi.useRealTimers()
    }
  })

  it('cost nothing when nothing changed', async () => {
    const { rev } = await sync(ana, 0, [game(1, 'mango', 5)])
    expect((await sync(ana, rev, [game(1, 'mango', 5)])).rev).toBe(rev)
  })
})

describe('the rule in the database', () => {
  it('is the rule in core, for every pair of games', async () => {
    const copies = [
      game(1, 'crane'),
      game(1, 'crane,slate'),
      game(1, 'crane,slate,tulip'),
      game(1, 'slate'),
      game(1, 'mango', 5),
      game(1, 'mango', 6),
      game(1, 'crane,mango', 5),
      game(1, 'slate,mango', 5),
      game(1, 'crane,mango', 4),
      game(1, 'crane,crane,crane,crane,crane,crane', 5),
      game(1, 'crane,crane,crane,crane,crane,slate', 3),
    ]
    const id = (await ana.me()).account?.id ?? ''
    const send = (copy: SyncedGame) => exchange(env.DB, id, 'past', 0, [copy])
    for (const stored of copies) {
      for (const incoming of copies) {
        await env.DB.prepare('DELETE FROM results').run()
        await send(stored)
        const winner = replaces(incoming, stored) ? incoming : stored
        const { games } = await send(incoming)
        expect(games, `${encodeGames([incoming])} after ${encodeGames([stored])}`).toBe(
          encodeGames([winner]),
        )
      }
    }
  })
})

describe('what a browser sends', () => {
  it('is checked against the answer and the clock', async () => {
    const { games } = await sync(ana, 0, [
      game(1, 'crane', 5),
      game(2, 'crane,tulip', Date.now() + 9e9),
      game(0, 'zebra,crane', 5),
    ])
    expect(games?.map(({ no, guesses }) => [no, guesses.join()]).sort()).toEqual([
      [0, 'zebra'],
      [1, 'crane'],
      [2, 'crane,tulip'],
    ])
    expect(games?.find(({ no }) => no === 1)?.finishedAt).toBeNull()
    expect(games?.find(({ no }) => no === 2)?.finishedAt).toBeLessThanOrEqual(Date.now())
  })

  it('may hold numbers that do not exist, which are left out', async () => {
    const { games } = await sync(ana, 0, [
      game(1, 'mango', 5),
      game(10, 'crane'),
      game(99_999, 'crane'),
    ])
    expect(games).toEqual([game(1, 'mango', 5)])
  })

  it('keeps the mark of a game that was added later', async () => {
    const { games } = await sync(ana, 0, [{ ...game(1, 'mango', 5), imported: true }])
    expect(games?.[0]?.imported).toBe(true)
  })

  it.each([
    ['nothing', null],
    ['another form', { since: 0, games: '1 0 0 CRANE' }],
    ['a revision below zero', { since: -1, games: '' }],
    ['too many games', { since: 0, games: Array(201).fill('1 0 0 crane').join('\n') }],
  ])('is refused when it is %s', async (_, body) => {
    const player = (await ana.me()).account?.id
    expect((await ana.post('/sync/past', body && { player, ...body })).status).toBe(400)
  })

  it('is refused when it is huge', async () => {
    const games = 'x'.repeat(20_000)
    expect((await ana.post('/sync/past', { since: 0, games })).status).toBe(413)
  })
})

describe('who may sync', () => {
  it('needs an account and this site', async () => {
    const body = { player: 'x', since: 0, games: '1 0 0 crane' }
    expect((await new Browser().post('/sync/past', body)).status).toBe(401)
    const elsewhere = await ana.send('POST', '/sync/past', body, { origin: 'https://evil.test' })
    expect(elsewhere.status).toBe(403)
    expect((await sync(ana, 0)).games).toEqual([])
  })

  it('refuses the games of whoever was signed in before', async () => {
    const body = { player: 'someone-else', since: 0, games: '1 0 0 crane' }
    const response = await ana.post('/sync/past', body)
    expect([response.status, await ana.errorOf(response)]).toEqual([409, 'other_account'])
    expect((await sync(ana, 0)).games).toEqual([])
  })

  it('never shows the games of someone else', async () => {
    const ben = new Browser()
    await ben.signUp('ben')
    await sync(ana, 0, [game(1, 'mango', 5)])
    await sync(ben, 0, [game(1, 'crane')])
    expect((await sync(ben, 0)).games).toEqual([game(1, 'crane')])
    expect((await sync(ana, 0)).games).toEqual([game(1, 'mango', 5)])
  })
})

describe('the owner', () => {
  const change = (path: string, body: unknown) =>
    ana.send('POST', `/admin${path}`, body, {
      authorization: 'Bearer a-key-that-only-tests-use',
    })
  const status = () => env.DB.prepare('SELECT status, finished_at FROM results').first()

  it('can correct a word, and the stored results follow', async () => {
    const { rev } = await sync(ana, 0, [game(1, 'crane,melon')])
    const fix = (answer: string) =>
      change('/puzzles', { no: 1, answer, again: answer, confirm: true })
    try {
      expect((await (await fix('melon')).json<AdminOverview>()).count).toBe(10)
      expect(await status()).toEqual({ status: 'won', finished_at: expect.any(Number) })
      // Devices that have the game already hear about it.
      expect((await sync(ana, rev)).games).toEqual([
        { ...game(1, 'crane,melon'), finishedAt: expect.any(Number) },
      ])
    } finally {
      await fix('mango')
    }
    expect(await status()).toEqual({ status: 'playing', finished_at: null })
  })

  it('can switch the puzzles off, and games are still saved', async () => {
    await change('/pack', { enabled: false })
    try {
      expect((await sync(ana, 0, [game(1, 'mango', 5)])).games).toEqual([game(1, 'mango', 5)])
    } finally {
      await change('/pack', { enabled: true })
    }
  })
})

describe('a database that was set back to an earlier day', () => {
  it('sends everything it has, with its own lower revision', async () => {
    await sync(ana, 0, [game(0, 'crane,zebra', 5)])
    expect(await sync(ana, 40)).toEqual({ rev: 1, games: [game(0, 'crane,zebra', 5)] })
    await env.DB.prepare('DELETE FROM results').run()
    expect(await sync(ana, 40)).toEqual({ rev: 0, games: [] })
  })
})

describe('a large archive', () => {
  it('reads only what is new', async () => {
    const plan = await env.DB.prepare(
      'EXPLAIN QUERY PLAN SELECT * FROM results WHERE user_id = ? AND rev > ?',
    )
      .bind('x', 1)
      .all<{ detail: string }>()
    expect(plan.results[0]?.detail).toContain('results_rev')
  })
})

import { env } from 'cloudflare:workers'
import {
  decodeKept2048,
  encodeSent2048,
  type Kept2048,
  MOST_MOVES_2048,
  replaces2048,
  type Sent2048,
  settle2048,
} from '@games/core'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { exchange2048, READ_2048 } from '../src/sync-2048.ts'
import { Browser, stubServices } from './browser.ts'
import { played2048, sent2048 } from './play-2048.ts'

let ana: Browser
let id: string
beforeAll(async () => {
  stubServices()
  ana = new Browser()
  await ana.signUp('ana')
  id = (await ana.me()).account?.id ?? ''
}, 60_000)
beforeEach(async () => {
  await env.DB.batch(['games_2048', 'counts'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)))
})
afterAll(async () => {
  vi.unstubAllGlobals()
  await env.DB.prepare('DELETE FROM user').run()
})

async function sync(browser: Browser, since: number, games: Sent2048[] = []) {
  const response = await browser.sync(since, encodeSent2048(games), '2048')
  expect(response.status).toBe(200)
  const answer = await response.json<{ rev: number; games: string }>()
  return { rev: answer.rev, games: decodeKept2048(answer.games) }
}

const whole = played2048(1)
const part = played2048(2, 30)

describe('a game of 2048', () => {
  it('is judged by its moves, and keeps them only while it is open', async () => {
    const { rev, games } = await sync(ana, 0, [sent2048(whole), sent2048(part)])
    expect(rev).toBe(1)
    expect(games).toEqual([
      expect.objectContaining({ id: whole.id, state: 'over', score: whole.score, moves: '' }),
      expect.objectContaining({ id: part.id, state: 'open', n: 30, moves: part.moves }),
    ])
  })

  it('reaches the other device, and only once', async () => {
    const first = await sync(ana, 0, [sent2048(part)])
    expect(await sync(ana, 0)).toEqual(first)
    expect(await sync(ana, first.rev)).toEqual({ rev: first.rev, games: [] })
    const longer = played2048(2, 50)
    const second = await sync(ana, first.rev, [sent2048(longer)])
    expect((await sync(ana, first.rev)).games).toEqual(second.games)
    expect(second.games).toMatchObject([{ n: 50, moves: longer.moves }])
  })

  it('cannot be made better once it is over', async () => {
    await sync(ana, 0, [sent2048(whole)])
    const other = played2048(1, 100_000, ['u', 'l', 'd', 'r'])
    const again = await sync(ana, 1, [sent2048(other)])
    expect(again.games).toMatchObject([
      { state: 'over', score: whole.score, n: whole.moves.length },
    ])
    expect(again.rev).toBe(1)
  })

  it('without a possible move is nothing', async () => {
    expect(await sync(ana, 0, [{ ...sent2048(part), moves: '' }])).toEqual({ rev: 0, games: [] })
  })

  it('follows the same rule as in core, whatever is stored', async () => {
    const copies = [
      sent2048(part),
      sent2048(part, { left: true }),
      sent2048(played2048(2, 40)),
      sent2048(played2048(2, 40), { left: true }),
      sent2048(played2048(2)),
      sent2048(played2048(2, 100_000, ['u', 'r', 'l', 'd'])),
    ]
    const judge = (copy: Sent2048) => settle2048(copy, Date.now()) as Kept2048
    for (const stored of copies) {
      for (const incoming of copies) {
        await env.DB.prepare('DELETE FROM games_2048').run()
        await exchange2048(env.DB, id, 0, [stored])
        const { games } = await exchange2048(env.DB, id, 0, [incoming])
        const [a, b] = [judge(stored), judge(incoming)]
        expect(decodeKept2048(games)).toEqual([replaces2048(b, a) ? b : a])
      }
    }
  })

  it('keeps the time when it ended, although a longer copy comes later', async () => {
    await sync(ana, 0, [sent2048(part, { left: true })])
    await env.DB.prepare('UPDATE games_2048 SET received_at = 7').run()
    await sync(ana, 0, [sent2048(played2048(2))])
    expect(await env.DB.prepare('SELECT received_at FROM games_2048').first('received_at')).toBe(7)
  })
})

describe('what is not accepted', () => {
  const body = (games: string, player = id) => ({ player, since: 0, games })
  const answer = async (browser: Browser, games: string, player = id) => {
    const response = await browser.post('/sync/2048', body(games, player))
    return [response.status, await browser.errorOf(response)]
  }

  it('is anything from someone else, or from another site', async () => {
    const games = encodeSent2048([sent2048(part)])
    expect(await answer(new Browser(), games)).toEqual([401, 'signed_out'])
    expect(await answer(ana, games, 'somebody')).toEqual([409, 'other_account'])
    const elsewhere = await ana.send('POST', '/sync/2048', body(games), {
      origin: 'https://x.test',
    })
    expect(elsewhere.status).toBe(403)
  })

  it('is damaged text, or more moves than one request may hold', async () => {
    expect(await answer(ana, 'x')).toEqual([400, 'bad_request'])
    const many = Array.from({ length: 40 }, (_, n) => sent2048(played2048(n + 5, 100)))
    expect(await answer(ana, encodeSent2048(many))).toEqual([400, 'bad_request'])
    const long = { ...sent2048(part), moves: 'l'.repeat(MOST_MOVES_2048 + 2000) }
    expect(await answer(ana, encodeSent2048([long]))).toEqual([413, 'too_large'])
  })

  it('is more in a day than anyone can play', async () => {
    await sync(ana, 0, [sent2048(part)])
    expect(await env.DB.prepare("SELECT n FROM counts WHERE what LIKE '2048 %'").first('n')).toBe(
      1000,
    )
    await env.DB.prepare("UPDATE counts SET n = 2000000 WHERE what LIKE '2048 %'").run()
    expect(await answer(ana, encodeSent2048([sent2048(whole)]))).toEqual([429, 'slow_down'])
    // Asking for what is new still works.
    expect((await sync(ana, 0)).games).toHaveLength(1)
  })

  it('takes the longest game there can be', async () => {
    const long = { ...sent2048(whole), moves: whole.moves.padEnd(MOST_MOVES_2048, 'l') }
    expect((await sync(ana, 0, [long])).games).toMatchObject([{ n: whole.moves.length }])
  })
})

describe('a long record', () => {
  const fill = (count: number) =>
    env.DB.prepare(
      `INSERT INTO games_2048 SELECT ?1, printf('%016x', key), 2, 0, 900, 12000, 10, key, 1, key + 1, ''
       FROM json_each(?2)`,
    ).bind(id, JSON.stringify(Array(count).fill(0)))

  it('comes to a new device in one answer', async () => {
    await fill(5000).run()
    expect((await sync(ana, 0)).games).toHaveLength(5000)
  })

  it('costs only what is new', async () => {
    await fill(5000).run()
    const { meta } = await env.DB.prepare(READ_2048).bind(id, 4998, '[]').all()
    expect(meta.rows_read).toBeLessThan(20)
  })
})

it('goes into the download, and is gone with the account', async () => {
  const ben = new Browser()
  await ben.signUp('ben')
  await sync(ben, 0, [sent2048(whole), sent2048(part)])
  const saved = await (await ben.get('/me/export')).json<{ games2048: unknown[] }>()
  expect(saved.games2048).toHaveLength(2)
  expect(saved.games2048).toContainEqual(
    expect.objectContaining({ id: whole.id, state: 'over', score: whole.score, openMoves: '' }),
  )
  expect((await ben.send('DELETE', '/me')).status).toBe(200)
  for (const table of ['games_2048', "counts WHERE what LIKE '2048 %'"]) {
    expect(await env.DB.prepare(`SELECT count(*) AS n FROM ${table}`).first('n')).toBe(0)
  }
})

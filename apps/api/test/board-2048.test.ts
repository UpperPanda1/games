import { env } from 'cloudflare:workers'
import { type Board2048, encodeSent2048, type Sent2048, weekStart } from '@games/core'
import { beforeEach, expect, it } from 'vitest'
import { COUNT_2048 } from '../src/board-2048.ts'
import { Browser } from './browser.ts'
import { played2048, sent2048 } from './play-2048.ts'

class Player extends Browser {
  board = async () => (await this.get('/friends/boards/2048')).json<Board2048>()
  async play(...games: Sent2048[]) {
    expect((await this.sync(0, encodeSent2048(games), '2048')).status).toBe(200)
  }
}

let ana: Player
let ben: Player
let cleo: Player
const [first, second, third] = [played2048(1), played2048(2), played2048(3)]

beforeEach(async () => {
  await env.DB.batch(['user', 'counts'].map((table) => env.DB.prepare(`DELETE FROM ${table}`)))
  ;[ana, ben, cleo] = [new Player(), new Player(), new Player()]
  await ana.signUp('ana')
  await ben.signUp('ben')
  await cleo.signUp('cleo')
  await ana.post('/friends', { username: 'ben' })
  await ben.post('/friends', { username: 'ana' })
})

it('shows the figures of a player and all friends, and of nobody else', async () => {
  await ana.play(sent2048(first), sent2048(second))
  await ben.play(sent2048(third))
  await cleo.play(sent2048(third))
  const best = Math.max(first.score, second.score)
  const board = await ana.board()
  expect(board.you).toEqual({
    username: 'ana',
    name: 'ana',
    week: best,
    best,
    top: Math.max(...first.cells, ...second.cells),
    total: first.score + second.score,
    played: 2,
    rooms: 0,
  })
  expect(board.friends).toMatchObject([{ username: 'ben', best: third.score, played: 1 }])
  expect((await cleo.board()).friends).toEqual([])
  expect((await new Browser().get('/friends/boards/2048')).status).toBe(401)
})

it('leaves out open games and false starts', async () => {
  await ana.play(
    sent2048(played2048(4, 40)),
    sent2048(played2048(5, 20), { left: true }),
    sent2048(played2048(6, 130), { left: true }),
  )
  expect((await ana.board()).you).toMatchObject({ played: 1, best: played2048(6, 130).score })
})

it('keeps games from before the account, and those of last week, out of this week', async () => {
  await ana.play(sent2048(first, { imported: true }))
  expect((await ana.board()).you).toMatchObject({ week: 0, best: first.score })
  await ben.play(sent2048(second))
  expect((await ana.board()).friends[0]?.week).toBe(second.score)
  await env.DB.prepare('UPDATE tallies_2048 SET week = week - 1').run()
  expect((await ana.board()).friends[0]).toMatchObject({ week: 0, best: second.score })
  await env.DB.batch([
    env.DB.prepare('DELETE FROM tallies_2048'),
    env.DB.prepare('UPDATE games_2048 SET received_at = ?').bind(weekStart(Date.now()) - 1),
  ])
  expect((await ana.board()).friends[0]).toMatchObject({ week: 0, best: second.score })
})

it('counts again only after something has changed', async () => {
  await ana.play(sent2048(first))
  await ana.board()
  const id = (await ana.me()).account?.id
  const count = () => env.DB.prepare(COUNT_2048).bind(id, weekStart(Date.now()), Date.now()).run()
  expect((await count()).meta.changes).toBe(0)
  await ana.play(sent2048(second))
  expect((await count()).meta.changes).toBe(1)
})

it('reads each game no more than twice, as with words', async () => {
  const id = (await ana.me()).account?.id
  await env.DB.prepare(
    `INSERT INTO games_2048 SELECT ?1, printf('%016x', key), 2, 0, 900, 12000, 10, key, 1, key + 1, ''
     FROM json_each(?2)`,
  )
    .bind(id, JSON.stringify(Array(2000).fill(0)))
    .run()
  const { meta } = await env.DB.prepare(COUNT_2048)
    .bind(id, weekStart(Date.now()), Date.now())
    .run()
  expect(meta.rows_read).toBeLessThan(4100)
  expect((await ana.board()).you).toMatchObject({ played: 2000, total: 24_000_000 })
})

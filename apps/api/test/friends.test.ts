import { env } from 'cloudflare:workers'
import { type Circle, type Comparison, encodeGames, type SyncedGame, weekStart } from '@games/core'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { READ_CHANGED } from '../src/friends.ts'
import { savePresence, saveTally } from '../src/room-presence.ts'
import { Browser } from './browser.ts'
import { WORDS } from './setup.ts'

const DAY = 86_400_000
/** A Wednesday, long after every puzzle of the tests has opened. */
const WEDNESDAY = Date.parse('2026-12-30T12:00:00Z')

class Player extends Browser {
  username: string
  constructor(username: string) {
    super()
    this.username = username
  }
  id = async () => (await this.me()).account?.id ?? ''
  circle = async () => (await this.get('/friends')).json<Circle>()
  add = (friend: Player | string) =>
    this.post('/friends', { username: typeof friend === 'string' ? friend : friend.username })
  decline = (friend: Player) => this.post(`/friends/${friend.username}/decline`, {})
  remove = (friend: Player) => this.send('DELETE', `/friends/${friend.username}`)
  /** Finishes puzzles: a number of guesses for each, or 7 for a miss. */
  async play(results: Record<number, number>, more: Partial<SyncedGame> = {}) {
    const games = Object.entries(results).map(([no, n], i) => {
      const guesses = Array<string>(Math.min(n, 6)).fill('crane')
      if (n <= 6) guesses[n - 1] = WORDS[Number(no)] ?? ''
      const finishedAt = Date.now() - 1000 + i
      return { no: Number(no), guesses, hard: false, finishedAt, imported: false, ...more }
    })
    expect((await this.sync(0, encodeGames(games))).status).toBe(200)
  }
}

let ana: Player
let ben: Player
let cleo: Player

beforeEach(async () => {
  await env.DB.batch(['user', 'counts'].map((table) => env.DB.prepare(`DELETE FROM ${table}`)))
  ;[ana, ben, cleo] = [new Player('ana'), new Player('ben'), new Player('cleo')]
  for (const player of [ana, ben, cleo]) {
    expect((await player.signUp(player.username)).status).toBe(201)
  }
  await ben.send('PATCH', '/me', { name: 'Benedict' })
})

/** Three wins and a loss, over and over, long ago. */
async function manyGames(id: string, count: number) {
  await env.DB.prepare(
    `INSERT INTO results
     SELECT ?1, 'past', key + 10, CASE key % 4 WHEN 3 THEN 'lost' ELSE 'won' END, 'x', 6, 0, 0,
       key + 1, 1, key + 1
     FROM json_each(?2)`,
  )
    .bind(id, JSON.stringify(Array(count).fill(0)))
    .run()
}

async function befriend(a: Player, b: Player) {
  await a.add(b)
  expect((await b.add(a)).status).toBe(200)
}
const names = (people: { username: string }[]) => people.map(({ username }) => username)

describe('making friends', () => {
  it('takes a request and a yes', async () => {
    const asked: Circle = await (await ana.add('  BEN ')).json()
    expect(asked).toMatchObject({ friends: [], waiting: ['ben'], asked: [] })
    // The name of a stranger is not given away.
    expect(JSON.stringify(asked)).not.toContain('Benedict')
    expect(await ben.circle()).toMatchObject({
      friends: [],
      waiting: [],
      asked: [{ username: 'ana', name: 'ana' }],
    })
    await ben.add(ana)
    const [one, two] = [await ana.circle(), await ben.circle()]
    expect(one.friends).toMatchObject([{ username: 'ben', name: 'Benedict' }])
    expect(one).toMatchObject({ waiting: [], asked: [] })
    expect(names(two.friends)).toEqual(['ana'])
    expect(await cleo.circle()).toMatchObject({ friends: [], waiting: [], asked: [], rooms: [] })
  })

  it('makes friends of two who ask each other at the same moment', async () => {
    await Promise.all([ana.add(ben), ben.add(ana)])
    expect(names((await ana.circle()).friends)).toEqual(['ben'])
    expect(names((await ben.circle()).friends)).toEqual(['ana'])
  })

  it('does not happen with oneself, with nobody, or twice', async () => {
    expect(await ana.errorOf(await ana.add('Ana'))).toBe('yourself')
    for (const wrong of ['nobody_here', '', 'x', "a' OR 1=1", '%']) {
      expect(await ana.errorOf(await ana.add(wrong))).toBe('no_player')
    }
    await befriend(ana, ben)
    expect((await ana.add(ben)).status).toBe(200)
    expect((await ana.circle()).friends).toHaveLength(1)
  })

  it('turns someone down for good, without telling them', async () => {
    await ana.add(ben)
    expect(await (await ben.decline(ana)).json()).toMatchObject({ asked: [], friends: [] })
    expect((await ana.circle()).waiting).toEqual(['ben'])
    // Taking it back and asking again gets around nothing.
    await ana.remove(ben)
    await ana.add(ben)
    expect((await ben.circle()).asked).toEqual([])
    // Ben may still change his mind, and then the open wish of Ana counts.
    await ben.add(ana)
    expect(names((await ana.circle()).friends)).toEqual(['ben'])
  })

  it('shows whom you have turned down, and lets them back', async () => {
    await ana.add(ben)
    await ben.decline(ana)
    expect(await ben.circle()).toMatchObject({ declined: ['ana'], asked: [] })
    expect((await ana.circle()).declined).toEqual([])
    const allowed: Circle = await (await ben.remove(ana)).json()
    expect(allowed).toMatchObject({ declined: [], asked: [{ username: 'ana' }] })
  })

  it('cannot decline what was not asked, or end a friendship that way', async () => {
    await ben.decline(ana)
    await ana.add(ben)
    expect((await ben.circle()).asked).toHaveLength(1)
    await ben.add(ana)
    await ben.decline(ana)
    expect((await ben.circle()).friends).toHaveLength(1)
  })

  it('takes a request back', async () => {
    await ana.add(ben)
    expect(await (await ana.remove(ben)).json()).toMatchObject({ waiting: [] })
    expect((await ben.circle()).asked).toEqual([])
  })

  it('ends on both sides, and can begin again', async () => {
    await befriend(ana, ben)
    await ben.remove(ana)
    for (const player of [ana, ben]) {
      expect(await player.circle()).toMatchObject({ friends: [], asked: [], waiting: [] })
    }
    await befriend(ana, ben)
    expect((await ana.circle()).friends).toHaveLength(1)
  })

  it('leaves nothing behind when an account goes', async () => {
    await befriend(ana, ben)
    await cleo.add(ana)
    await ana.play({ 1: 3 })
    const id = await ana.id()
    await ana.send('DELETE', '/me')
    const { results } = await env.DB.prepare('SELECT what FROM counts').all<{ what: string }>()
    expect(results.filter(({ what }) => what.includes(id))).toEqual([])
    expect((await ben.circle()).friends).toEqual([])
    expect((await cleo.circle()).waiting).toEqual([])
    expect(await env.DB.prepare('SELECT count(*) AS n FROM friends').first('n')).toBe(0)
  })

  it('has limits on friends and on tries', async () => {
    const id = await ana.id()
    await env.DB.batch(
      Array.from({ length: 200 }, (_, i) => [
        env.DB.prepare(
          "INSERT INTO user VALUES (?1, ?1, ?1 || '@name.invalid', 0, NULL, 'x', 'x')",
        ).bind(`p${i}`),
        env.DB.prepare("INSERT INTO friends VALUES (?, ?, 'yes', 1)").bind(id, `p${i}`),
      ]).flat(),
    )
    const full = await ana.add(ben)
    expect([full.status, await ana.errorOf(full)]).toEqual([409, 'full'])
    expect((await ana.add('p77')).status).toBe(200)
    await env.DB.prepare("UPDATE counts SET n = 100 WHERE what LIKE 'ask %'").run()
    expect(await ana.errorOf(await ana.add('p77'))).toBe('slow_down')
  })

  it('tells how many requests wait, with every sync', async () => {
    await befriend(ana, cleo)
    await ben.add(ana)
    expect(await (await ana.sync(0, '')).json()).toMatchObject({ asked: 1 })
    await ana.decline(ben)
    expect(await (await ana.sync(0, '')).json()).toMatchObject({ asked: 0 })
  })
})

describe('who may ask', () => {
  it('is only someone who is signed in, from this site', async () => {
    const stranger = new Browser()
    for (const [method, path] of [
      ['GET', '/friends'],
      ['GET', '/friends/ana'],
      ['GET', '/friends/puzzles/1'],
      ['POST', '/friends'],
      ['PATCH', '/friends'],
      ['DELETE', '/friends/ana'],
      ['POST', '/friends/ana/decline'],
    ] as const) {
      expect((await stranger.send(method, path)).status, `${method} ${path}`).toBe(401)
    }
    const evil = { origin: 'https://evil.test' }
    expect((await ana.send('POST', '/friends', { username: 'ben' }, evil)).status).toBe(403)
    expect((await ana.send('DELETE', '/friends/ben', undefined, evil)).status).toBe(403)
  })

  it('learns nothing about someone who is no friend', async () => {
    await befriend(ana, ben)
    await cleo.add(ana)
    await ana.play({ 1: 3 })
    // Not from a request that waits, and not from the friend of a friend.
    for (const player of [cleo, ben]) {
      const target = player === ben ? 'cleo' : 'ana'
      const answer = await player.get(`/friends/${target}`)
      expect([answer.status, await player.errorOf(answer)]).toEqual([404, 'no_friend'])
    }
    expect(await (await cleo.get('/friends/puzzles/1')).json()).toEqual([])
    expect((await cleo.circle()).friends).toEqual([])
    const unknown = await cleo.get('/friends/nobody_here')
    expect([unknown.status, await cleo.errorOf(unknown)]).toEqual([404, 'no_friend'])
  })

  it('never sees an internal id', async () => {
    await befriend(ana, ben)
    const id = await ben.id()
    await savePresence(env.DB, 'ABCDEF', {
      accounts: [id],
      players: 1,
      locked: false,
      playing: false,
    })
    const paths = ['/friends', '/friends/ben', '/friends/puzzles/1']
    for (const path of paths) expect(await (await ana.get(path)).text()).not.toContain(id)
  })
})

describe('the figures of friends', () => {
  const figures = async (player: Player, of: Player) => {
    const { you, friends } = await player.circle()
    return [you, ...friends].find(({ username }) => username === of.username)
  }

  it('come from the games, and follow every change of them', async () => {
    await befriend(ana, ben)
    expect(await figures(ana, ben)).toMatchObject({ played: 0, won: 0, streak: 0, points: 0 })
    await ben.play({ 0: 3, 1: 2, 2: 7, 3: 4, 4: 1, 5: 6 })
    expect(await figures(ana, ben)).toMatchObject({
      played: 6,
      won: 5,
      guesses: 3 + 2 + 7 + 4 + 1 + 6,
      streak: 3,
      points: 4 + 5 + 0 + 3 + 6 + 1,
    })
    await ben.play({ 6: 5 })
    expect(await figures(ana, ben)).toMatchObject({ played: 7, streak: 4, points: 21 })
    // The player's own figures are there too, from both sides.
    expect(await figures(ben, ben)).toMatchObject({ played: 7 })
  })

  it('count a game in progress for nothing', async () => {
    await befriend(ana, ben)
    const open = { guesses: ['crane'], finishedAt: null }
    await ben.play({ 1: 1 }, open)
    expect(await figures(ana, ben)).toMatchObject({ played: 0, guesses: 0 })
  })

  it('are only counted again when games have changed', async () => {
    await befriend(ana, ben)
    await ben.play({ 1: 3 })
    await ana.circle()
    await env.DB.prepare('UPDATE tallies SET won = 77').run()
    expect(await figures(ana, ben)).toMatchObject({ won: 77 })
    await ben.play({ 2: 3 })
    expect(await figures(ana, ben)).toMatchObject({ won: 2 })
  })

  it('give points for ten puzzles a day and none for added old games', async () => {
    await befriend(ana, ben)
    await ben.play({ 0: 1 }, { imported: true })
    expect(await figures(ana, ben)).toMatchObject({ won: 1, points: 0 })
    await ben.play({ 1: 6, 2: 6, 3: 6, 4: 6, 5: 6, 6: 6, 7: 6, 8: 6, 9: 6 })
    expect(await figures(ana, ben)).toMatchObject({ won: 10, points: 9 })
    // Pretend that two more had come before the last ones on the same day.
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO results SELECT user_id, 'past', 100 + no, status, guesses, 1, hard, 0,
           finished_at, received_at - 1, 99 FROM results WHERE no IN (1, 2, 3)`,
      ),
    ])
    expect(await figures(ana, ben)).toMatchObject({ points: 3 * 6 + 7 })
  })

  it('begin again on Monday, without anything being written', async () => {
    await befriend(ana, ben)
    await ben.play({ 1: 3 })
    await env.DB.prepare('UPDATE results SET received_at = ?').bind(WEDNESDAY).run()
    vi.spyOn(Date, 'now').mockReturnValue(WEDNESDAY)
    expect(await figures(ana, ben)).toMatchObject({ points: 4, won: 1 })
    vi.spyOn(Date, 'now').mockReturnValue(WEDNESDAY + 4 * DAY + DAY / 2 - 1)
    expect(await figures(ana, ben)).toMatchObject({ points: 4 })
    vi.spyOn(Date, 'now').mockReturnValue(WEDNESDAY + 4 * DAY + DAY / 2)
    expect(await figures(ana, ben)).toMatchObject({ points: 0, won: 1 })
    vi.restoreAllMocks()
  })

  it('do not count a finished game again for the week when a better copy comes', async () => {
    await ben.play({ 1: 3 })
    await env.DB.prepare('UPDATE results SET received_at = 5').run()
    await ben.play({ 1: 2 }, { finishedAt: Date.now() - 50 * DAY })
    const row = await env.DB.prepare('SELECT n, received_at FROM results').first()
    expect(row).toEqual({ n: 2, received_at: 5 })
  })

  it('start the new week with a game that came just after midnight', async () => {
    const monday = WEDNESDAY + 4 * DAY + DAY / 2
    await befriend(ana, ben)
    await ben.play({ 1: 3 })
    await env.DB.prepare('UPDATE results SET received_at = ?')
      .bind(monday + 5)
      .run()
    // Someone looked a moment before midnight, by the clock of another server.
    vi.spyOn(Date, 'now').mockReturnValue(monday - 1)
    await ana.circle()
    vi.spyOn(Date, 'now').mockReturnValue(monday + 10)
    expect(await figures(ana, ben)).toMatchObject({ points: 4 })
    vi.restoreAllMocks()
  })

  it('cost two rows a game, and nothing while nobody has played', async () => {
    await befriend(ana, ben)
    const id = await ben.id()
    await manyGames(id, 1000)
    const bound = [await ana.id(), weekStart(Date.now()), Date.now()]
    const { meta } = await env.DB.prepare(READ_CHANGED)
      .bind(...bound)
      .all()
    expect(meta.rows_read).toBeLessThan(2100)
    expect(await figures(ana, ben)).toMatchObject({ played: 1000, won: 750, streak: 3 })
    const again = await env.DB.prepare(READ_CHANGED)
      .bind(...bound)
      .all()
    expect(again.meta.rows_read).toBeLessThan(30)
  })

  it('of a long record are counted again only after some minutes', async () => {
    await befriend(ana, ben)
    await manyGames(await ben.id(), 500)
    expect(await figures(ana, ben)).toMatchObject({ played: 500 })
    await ben.play({ 1: 2 })
    expect(await figures(ana, ben)).toMatchObject({ played: 500 })
    const now = Date.now()
    vi.spyOn(Date, 'now').mockReturnValue(now + 3 * 60_000)
    expect(await figures(ana, ben)).toMatchObject({ played: 501 })
    vi.restoreAllMocks()
  })

  it('of many friends are counted a few at a time, your own first', async () => {
    const others = Array.from({ length: 25 }, (_, i) => `friend${i}`)
    const now = Date.now()
    await env.DB.batch(
      others.flatMap((id) => [
        env.DB.prepare(
          `INSERT INTO user (id, name, email, emailVerified, createdAt, updatedAt)
           VALUES (?1, ?1, ?1 || '@name.invalid', 0, '', '')`,
        ).bind(id),
      ]),
    )
    const me = await ana.id()
    for (const id of [me, ...others]) await manyGames(id, 4)
    await env.DB.prepare(
      `INSERT INTO friends SELECT ?1, id, 'yes', ?2 FROM user WHERE id LIKE 'friend%'
       UNION ALL SELECT id, ?1, 'yes', ?2 FROM user WHERE id LIKE 'friend%'`,
    )
      .bind(me, now)
      .run()
    const first = await ana.circle()
    expect(first.you.played).toBe(4)
    expect(first.friends.filter(({ played }) => played === 4)).toHaveLength(19)
    expect((await ana.circle()).friends.every(({ played }) => played === 4)).toBe(true)
  })

  it('include the rooms', async () => {
    await befriend(ana, ben)
    await saveTally(env.DB, [
      { account: await ana.id(), won: false },
      { account: await ben.id(), won: true },
    ])
    expect(await figures(ana, ben)).toMatchObject({ roomsPlayed: 1, roomsWon: 1 })
    expect(await figures(ana, ana)).toMatchObject({ roomsPlayed: 1, roomsWon: 0 })
  })
})

describe('comparing with a friend', () => {
  it('uses the puzzles that both have finished', async () => {
    await befriend(ana, ben)
    await ana.play({ 0: 3, 1: 7, 2: 2, 9: 4 })
    await ben.play({ 1: 5, 2: 2, 3: 1, 9: 6 })
    await ben.play({ 0: 1 }, { guesses: ['crane'], finishedAt: null })
    const { you, friend, shared, friendsSince }: Comparison = await (
      await ana.get('/friends/BEN')
    ).json()
    expect(shared).toEqual([
      { no: 9, you: 4, friend: 6 },
      { no: 2, you: 2, friend: 2 },
      { no: 1, you: 7, friend: 5 },
    ])
    expect([you.username, friend.name]).toEqual(['ana', 'Benedict'])
    expect([you.played, friend.played]).toEqual([4, 4])
    expect(friendsSince).toBeGreaterThan(Date.now() - 60_000)
  })

  it('shows what friends did with one puzzle, best first', async () => {
    await befriend(ana, ben)
    await befriend(ana, cleo)
    await ben.play({ 1: 7, 2: 3 })
    await cleo.play({ 1: 2 })
    expect(await (await ana.get('/friends/puzzles/1')).json()).toEqual([
      { username: 'cleo', name: 'cleo', guesses: ['crane', 'mango'] },
      { username: 'ben', name: 'Benedict', guesses: Array(6).fill('crane') },
    ])
    for (const no of ['x', '-1', '1.5']) {
      expect((await ana.get(`/friends/puzzles/${no}`)).status).toBe(404)
    }
  })
})

describe('the rooms of friends', () => {
  const room = async (players: Player[], more = {}) => ({
    accounts: await Promise.all(players.map((player) => player.id())),
    players: players.length + 1,
    locked: false,
    playing: false,
    ...more,
  })

  it('show with everyone you know in them', async () => {
    await befriend(ana, ben)
    await befriend(ana, cleo)
    await savePresence(env.DB, 'ABCDEF', await room([ben, cleo], { playing: true }))
    expect((await ana.circle()).rooms).toEqual([
      { code: 'ABCDEF', players: 3, playing: true, friends: ['ben', 'cleo'] },
    ])
    // Ben and Cleo do not know each other.
    expect((await ben.circle()).rooms).toEqual([])
  })

  it('keep the code to themselves while they are locked', async () => {
    await befriend(ana, ben)
    await savePresence(env.DB, 'ABCDEF', await room([ben], { locked: true }))
    expect((await ana.circle()).rooms).toEqual([
      { code: null, players: 2, playing: false, friends: ['ben'] },
    ])
  })

  it('stay hidden for someone who wants that, and forgotten ones do too', async () => {
    await befriend(ana, ben)
    await savePresence(env.DB, 'ABCDEF', await room([ben]))
    const hidden = await ben.send('PATCH', '/friends', { showRooms: false })
    expect(await hidden.json()).toMatchObject({ showRooms: false })
    expect((await ana.circle()).rooms).toEqual([])
    await ben.send('PATCH', '/friends', { showRooms: true })
    expect((await ana.circle()).rooms).toHaveLength(1)
    await env.DB.prepare('UPDATE rooms SET changed_at = changed_at - ?').bind(DAY).run()
    expect((await ana.circle()).rooms).toEqual([])
    expect((await ben.send('PATCH', '/friends', { showRooms: 'no' })).status).toBe(400)
  })
})

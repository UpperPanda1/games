import { evictDurableObject, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import {
  type Circle,
  type ClientMessage2048,
  canMove2048,
  type Grid2048,
  play2048,
  ROOM_PROTOCOL_2048,
  type RoomConfig2048,
  type RoomState2048,
  type ServerMessage2048,
} from '@games/core'
import { describe, expect, it, vi } from 'vitest'
import { cleanUp } from '../src/counts.ts'
import { READ_OPEN } from '../src/open-2048.ts'
import { Browser } from './browser.ts'
import { request, tabs } from './room-tab.ts'

const LONG: RoomConfig2048 = { mode: 'long', end: 'all' }
const TIME: RoomConfig2048 = { mode: 'time', minutes: 1, rounds: 1 }
const tab = tabs<ServerMessage2048, ClientMessage2048>(ROOM_PROTOCOL_2048)
type Tab = Awaited<ReturnType<typeof tab>>

const create = (body: unknown, headers: Record<string, string> = {}) =>
  request('/api/rooms/2048', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: {
      'content-type': 'application/json',
      'cf-connecting-ip': crypto.randomUUID(),
      ...headers,
    },
  })

async function newRoom(config: RoomConfig2048 = LONG): Promise<string> {
  const response = await create(config)
  expect(response.status).toBe(201)
  return (await response.json<{ code: string }>()).code
}

const stubOf = (code: string) => env.ROOMS_2048.get(env.ROOMS_2048.idFromName(code))
const stateOf = (code: string) =>
  runInDurableObject(stubOf(code), (_, ctx) => ctx.storage.kv.get<RoomState2048>('state'))
const change = (code: string, edit: (state: RoomState2048) => void) =>
  runInDurableObject(stubOf(code), async (_, ctx) => {
    const state = ctx.storage.kv.get<RoomState2048>('state')
    if (!state) throw new Error('No room')
    edit(state)
    ctx.storage.kv.put('state', state)
    await ctx.storage.setAlarm(Date.now() + 60_000)
  })
/** Pulls the current deadline into the past, then lets the alarm run. */
async function due(code: string) {
  await change(code, ({ phase }) => {
    if ('until' in phase) phase.until = Date.now()
  })
  expect(await runDurableObjectAlarm(stubOf(code))).toBe(true)
}

/** Possible moves, at most `most`. */
function play(id: string, from: Grid2048, most: number): string {
  let board = from
  let moves = ''
  while (moves.length < most && canMove2048(board.cells)) {
    for (const move of 'dlru') {
      const after = play2048(id, board, move)
      if (after.n === board.n) continue
      board = after
      moves += move
      break
    }
  }
  return moves
}

async function started(config: RoomConfig2048 = LONG, people: [Browser?, Browser?] = []) {
  const code = await newRoom(config)
  const ana = await tab(code, 'Ana', undefined, people[0])
  await ana.view('lobby')
  const ben = await tab(code, 'Ben', undefined, people[1])
  await ben.view('lobby')
  ana.send({ type: 'start' })
  await ben.view('countdown')
  await due(code)
  await Promise.all([ana.view('playing'), ben.view('playing')])
  return { code, ana, ben }
}

/** Sends the next moves of someone, and waits for the answer. */
async function move(who: Tab, most: number) {
  const now = who.got.findLast((m) => m.type === 'view')
  if (!now?.board?.id) throw new Error('No board')
  const { board } = now
  const moves = play(board.id ?? '', board, most)
  const { n, score } = board
  who.send({ type: 'moves', round: 0, from: n, score, moves })
  return who.seen((view) => view.board?.n === n + moves.length, who.got.length)
}

let count = 0
async function person(name: string) {
  const browser = new Browser()
  const username = `${name.toLowerCase()}_r${count++}`
  expect((await browser.signUp(username)).status).toBe(201)
  return { browser, username, id: (await browser.me()).account?.id ?? '' }
}
const circleOf = async (browser: Browser) =>
  (await (await request('/api/friends', { headers: { cookie: browser.cookie } })).json()) as Circle

describe('POST /api/rooms/2048', () => {
  it('returns a code of seven letters, which a word room never has', async () => {
    expect(await newRoom()).toMatch(/^[A-HJKMNP-Z2-9]{7}$/)
  })

  it.each([
    { mode: 'race', tile: 11, rounds: 3 },
    { mode: 'time', minutes: 60, rounds: 5 },
    { mode: 'moves', moves: 200, rounds: 1 },
    { mode: 'long', end: 'first' },
  ])('makes a room for $mode', async (config) => {
    expect((await create(config)).status).toBe(201)
  })

  it.each([
    { mode: 'race', tile: 3, rounds: 1 },
    { mode: 'time', minutes: 0, rounds: 1 },
    { mode: 'time', minutes: 61, rounds: 1 },
    { mode: 'time', minutes: 1.5, rounds: 1 },
    { mode: 'moves', moves: 200, rounds: 2 },
    { mode: 'long' },
    { mode: 'chess' },
    null,
  ])('refuses %o', async (config) => {
    expect((await create(config)).status).toBe(400)
  })

  it('refuses another website, and too many at once', async () => {
    expect((await create(LONG, { origin: 'https://evil.test' })).status).toBe(403)
    const from = { 'cf-connecting-ip': '203.0.113.77' }
    for (let i = 0; i < 10; i++) expect((await create(LONG, from)).status).toBe(201)
    expect((await create(LONG, from)).status).toBe(429)
  })
})

describe('a room of 2048', () => {
  it('takes moves, and tells everyone', async () => {
    const { ana, ben } = await started()
    const { board } = await move(ana, 20)
    expect(board).toMatchObject({ n: 20, state: 'open' })
    const seen = await ben.seen((view) => view.others[0]?.n === 20)
    expect(seen.others[0]).toMatchObject({ cells: board?.cells, score: board?.score, id: null })
  })

  it('answers a lot that does not fit with its own copy', async () => {
    const { ana } = await started()
    await move(ana, 10)
    const from = ana.got.length
    ana.send({ type: 'moves', round: 0, from: 3, score: 0, moves: 'uuu' })
    const answer = await ana.until((m) => (m.type === 'refused' ? m.problem : undefined), from)
    expect(answer).toEqual({ kind: 'behind' })
  })

  it('goes on after a restart of the room, and days later', async () => {
    const { code, ana, ben } = await started()
    await move(ana, 30)
    ana.close()
    ben.close()
    await vi.waitFor(async () => expect((await stateOf(code))?.emptyAt).not.toBeNull())
    await evictDurableObject(stubOf(code))
    await change(code, (state) => {
      const days = 6 * 86_400_000
      state.emptyAt = Date.now() - days
      for (const player of state.players) player.goneAt = Date.now() - days
    })
    expect(await runDurableObjectAlarm(stubOf(code))).toBe(true)
    const back = await tab(code, 'Ana', ana.token)
    expect((await back.view('playing')).board).toMatchObject({ n: 30, seat: 0 })
    await move(back, 5)
  })

  it('sleeps until it expires while nobody is there', async () => {
    const { code, ana, ben } = await started()
    ana.close()
    ben.close()
    await vi.waitFor(async () => expect((await stateOf(code))?.emptyAt).not.toBeNull())
    // The last absence that the clock has to look at is over after three minutes.
    await change(code, (state) => {
      state.emptyAt = Date.now() - 200_000
      for (const player of state.players) player.goneAt = Date.now() - 200_000
    })
    await runDurableObjectAlarm(stubOf(code))
    const next = await runInDurableObject(stubOf(code), (_, ctx) => ctx.storage.getAlarm())
    expect(next).toBeGreaterThan(Date.now() + 6.9 * 86_400_000)
  })

  it('lets someone join late, watch with the numbers, and choose to only watch', async () => {
    const { code, ana } = await started()
    await move(ana, 10)
    const cleo = await tab(code, 'Cleo')
    const view = await cleo.view('playing')
    expect(view.board).toBeNull()
    expect(view.others.every(({ id }) => id !== null)).toBe(true)
    cleo.send({ type: 'watch', on: true })
    await cleo.seen(({ players }) => players[2]?.watching === true)
  })

  it('looks for silent phones during a long round, without moving the alarm each time', async () => {
    const { code, ana } = await started({ mode: 'time', minutes: 60, rounds: 1 })
    const alarm = () => runInDurableObject(stubOf(code), (_, ctx) => ctx.storage.getAlarm())
    const set = await alarm()
    expect(set).toBeLessThanOrEqual(Date.now() + 5 * 60_000)
    await move(ana, 5)
    expect(await alarm()).toBe(set)
  })

  it('ends a time game with what was still on its way', async () => {
    const { code, ana, ben } = await started(TIME)
    await move(ana, 10)
    await due(code)
    await ben.view('closing')
    await move(ben, 40)
    await due(code)
    const { table } = await ana.view('results')
    expect(table.map(({ seat }) => seat)).toEqual([1, 0])
  })

  it('ignores junk, and asks a tab of the word game to reload', async () => {
    const { code, ana } = await started()
    const before = ana.got.length
    for (const junk of [
      '{"type":"moves","round":0,"from":0,"score":0,"moves":"xyz"}',
      '{"type":"moves","round":0,"from":0,"score":0,"moves":""}',
      `{"type":"moves","round":0,"from":0,"score":0,"moves":"${'u'.repeat(501)}"}`,
      '{"type":"guess","round":0,"index":0,"word":"crane"}',
    ]) {
      ana.send(junk)
    }
    ana.send({ type: 'end' })
    await ana.until((m) => (m.type === 'refused' ? m : undefined), before)
    expect(ana.got).toHaveLength(before + 1)
    const old = await tabs<ServerMessage2048, ClientMessage2048>(2)(code, 'Old')
    expect(await old.ended()).toBe('old')
  })

  it('closes when everyone has given up', async () => {
    const { code, ana, ben } = await started()
    ana.send({ type: 'leave' })
    expect(await ana.ended()).toBe('left')
    ben.send({ type: 'leave' })
    await vi.waitFor(async () => expect(await stateOf(code)).toBeUndefined())
  })
})

describe('players with an account', () => {
  it('find their open games on every device, until they give up', async () => {
    const [ana, ben] = [await person('Ana'), await person('Ben')]
    const { code, ...tabs } = await started(LONG, [ana.browser, ben.browser])
    const game = { code, config: LONG, players: 2, decided: false }
    await vi.waitFor(async () => {
      expect((await circleOf(ana.browser)).open).toEqual([{ ...game, names: [ben.username] }])
    })
    tabs.ana.close()
    const phone = await tab(code, 'Ana', undefined, ana.browser)
    expect((await phone.view('playing')).board?.seat).toBe(0)
    tabs.ben.send({ type: 'leave' })
    await vi.waitFor(async () => expect((await circleOf(ben.browser)).open).toEqual([]))
    await due(code)
    await vi.waitFor(async () =>
      expect((await circleOf(ana.browser)).open).toMatchObject([{ decided: true, names: [] }]),
    )
  })

  it('have their game counted once, with the win', async () => {
    const [ana, ben] = [await person('Ana'), await person('Ben')]
    const { code, ...tabs } = await started(TIME, [ana.browser, ben.browser])
    await move(tabs.ana, 30)
    await move(tabs.ben, 5)
    await due(code)
    await due(code)
    await tabs.ana.view('results')
    const read = () =>
      env.DB.prepare(
        'SELECT user_id, rooms_played, rooms_won FROM players_2048 WHERE user_id IN (?, ?)',
      )
        .bind(ana.id, ben.id)
        .all()
    await vi.waitFor(async () => expect((await read()).results).toHaveLength(2))
    expect((await read()).results).toEqual(
      expect.arrayContaining([
        { user_id: ana.id, rooms_played: 1, rooms_won: 1 },
        { user_id: ben.id, rooms_played: 1, rooms_won: 0 },
      ]),
    )
    const board = await request('/api/friends/boards/2048', {
      headers: { cookie: ana.browser.cookie },
    })
    expect(await board.json()).toMatchObject({ you: { rooms: 1 } })
  })

  it.each(['away', 'left'])('leave no name behind when the account is deleted, %s', async (how) => {
    const [ana, ben] = [await person('Ana'), await person('Ben')]
    const { code, ...tabs } = await started(LONG, [ana.browser, ben.browser])
    await vi.waitFor(async () => expect((await circleOf(ben.browser)).open).toHaveLength(1))
    if (how === 'left') {
      tabs.ben.send({ type: 'leave' })
      await vi.waitFor(async () => expect((await circleOf(ben.browser)).open).toEqual([]))
    }
    const gone = await request('/api/me', {
      method: 'DELETE',
      headers: { cookie: ben.browser.cookie },
    })
    expect(gone.status).toBe(200)
    const text = JSON.stringify(await stateOf(code))
    expect(text).not.toContain(ben.id)
    expect(text).not.toContain(ben.username)
    expect(text).toContain('Deleted player')
  })

  it('see the game of a friend with its kind', async () => {
    const ana = await person('Ana')
    const ben = await person('Ben')
    for (const [who, other] of [
      [ana, ben],
      [ben, ana],
    ] as const) {
      await request('/api/friends', {
        method: 'POST',
        body: JSON.stringify({ username: other.username }),
        headers: { cookie: who.browser.cookie, 'content-type': 'application/json' },
      })
    }
    const code = await newRoom()
    const one = await tab(code, 'Ana', undefined, ana.browser)
    await one.view('lobby')
    await vi.waitFor(async () =>
      expect((await circleOf(ben.browser)).rooms).toMatchObject([{ code, game: '2048' }]),
    )
  })

  it('do not find a game that has expired, and the night job removes it', async () => {
    const ana = await person('Ana')
    await env.DB.prepare(
      'INSERT INTO open_2048 VALUES (?, \'OLDGAME\', \'{"mode":"long","end":"all"}\', 2, 0, ?, 0)',
    )
      .bind(ana.id, Date.now() - 1)
      .run()
    expect((await circleOf(ana.browser)).open).toEqual([])
    await cleanUp(env.DB, Date.now())
    const left = "SELECT count(*) AS n FROM open_2048 WHERE code = 'OLDGAME'"
    expect(await env.DB.prepare(left).first('n')).toBe(0)
  })

  it('still see their friends when a room is of a kind that is not known any more', async () => {
    const ana = await person('Ana')
    await env.DB.prepare(
      `INSERT INTO open_2048 VALUES (?, 'NEWGAME', '{"mode":"new"}', 2, 0, ?, 0)`,
    )
      .bind(ana.id, Date.now() + 1000)
      .run()
    expect((await circleOf(ana.browser)).open).toEqual([])
  })

  it('cost few rows to look up', async () => {
    const { results, meta } = await env.DB.prepare(READ_OPEN).bind('nobody', Date.now()).all()
    expect(results).toEqual([])
    expect(meta.rows_read).toBeLessThanOrEqual(1)
  })
})

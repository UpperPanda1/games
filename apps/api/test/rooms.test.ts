import { evictDurableObject, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test'
import { env, exports } from 'cloudflare:workers'
import type { ClientMessage, RoomState, ServerMessage } from '@games/core'
import { describe, expect, it, vi } from 'vitest'
import { WORDS } from './setup.ts'

const ORIGIN = 'https://games.test'
const CONFIG = { words: 'past', rounds: 3, seconds: 180, hard: false }

const request = (path: string, init: RequestInit = {}) =>
  exports.default.fetch(
    new Request(ORIGIN + path, { ...init, headers: { origin: ORIGIN, ...init.headers } }),
  )
const create = (body: unknown = CONFIG, headers: Record<string, string> = {}) =>
  request('/api/rooms', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: {
      'content-type': 'application/json',
      'cf-connecting-ip': crypto.randomUUID(),
      ...headers,
    },
  })

async function newRoom(config: unknown = CONFIG): Promise<string> {
  const response = await create(config)
  expect(response.status).toBe(201)
  return (await response.json<{ code: string }>()).code
}

const stubOf = (code: string) => env.ROOMS.get(env.ROOMS.idFromName(code))
const stateOf = (code: string) =>
  runInDurableObject(stubOf(code), (_, ctx) => ctx.storage.kv.get<RoomState>('state'))

/** A browser tab: keeps every message, and can wait for the next one that fits. */
async function tab(code: string, name: string, token: string = crypto.randomUUID()) {
  const response = await request(`/api/rooms/${code}/socket`, { headers: { upgrade: 'websocket' } })
  const socket = response.webSocket
  if (!socket) throw new Error(`No socket: ${response.status}`)
  const got: ServerMessage[] = []
  const waiting = new Set<() => void>()
  socket.accept()
  socket.addEventListener('message', ({ data }) => {
    got.push(JSON.parse(String(data)))
    for (const check of waiting) check()
  })
  const send = (message: ClientMessage | string) =>
    socket.send(typeof message === 'string' ? message : JSON.stringify(message))
  const until = <T>(find: (message: ServerMessage) => T | undefined, from = 0) =>
    new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`${name} got ${JSON.stringify(got)}`)), 2000)
      const check = () => {
        for (const message of got.slice(from)) {
          const found = find(message)
          if (found === undefined) continue
          clearTimeout(timer)
          waiting.delete(check)
          resolve(found)
          return
        }
      }
      waiting.add(check)
      check()
    })
  const view = (phase: string, from = 0) =>
    until((m) => (m.type === 'view' && m.phase.name === phase ? m : undefined), from)
  send({ type: 'hello', v: 1, token, name })
  return { token, got, send, until, view, close: () => socket.close(1000, 'bye') }
}

async function startedRoom() {
  const code = await newRoom()
  const ana = await tab(code, 'Ana')
  await ana.view('lobby')
  const ben = await tab(code, 'Ben')
  await ben.view('lobby')
  ana.send({ type: 'start' })
  await ben.view('countdown')
  await due(code)
  await Promise.all([ana.view('playing'), ben.view('playing')])
  const state = await stateOf(code)
  const answer = state?.words[0]?.answer ?? ''
  return { code, ana, ben, answer }
}

/** Pull the current deadline into the past, then let the alarm run. */
async function due(code: string) {
  await runInDurableObject(stubOf(code), async (_, ctx) => {
    const state = ctx.storage.kv.get<RoomState>('state')
    if (!state || !('until' in state.phase)) throw new Error('Nothing is due')
    state.phase.until = Date.now()
    ctx.storage.kv.put('state', state)
    await ctx.storage.setAlarm(Date.now() + 60_000)
  })
  expect(await runDurableObjectAlarm(stubOf(code))).toBe(true)
}

describe('POST /api/rooms', () => {
  it('returns a six-character code without look-alikes', async () => {
    expect(await newRoom()).toMatch(/^[A-HJKMNP-Z2-9]{6}$/)
  })

  it.each([
    ['unknown words', { ...CONFIG, words: 'klingon' }],
    ['odd rounds', { ...CONFIG, rounds: 4 }],
    ['odd time', { ...CONFIG, seconds: 1 }],
    ['nothing', null],
  ])('refuses %s', async (_, config) => {
    const response = await create(config)
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({ error: { code: 'bad_request' } })
  })

  it('refuses another website', async () => {
    expect((await create(CONFIG, { origin: 'https://evil.test' })).status).toBe(403)
  })

  it('limits how many rooms one address can make', async () => {
    const statuses: number[] = []
    for (let i = 0; i < 12; i++) {
      statuses.push((await create(CONFIG, { 'cf-connecting-ip': '203.0.113.9' })).status)
    }
    expect(statuses.slice(0, 10)).toEqual(Array(10).fill(201))
    expect(statuses.slice(10)).toEqual([429, 429])
  })
})

describe('opening a room', () => {
  it('needs a socket, a real code and the same website', async () => {
    const code = await newRoom()
    expect((await request(`/api/rooms/${code}/socket`)).status).toBe(426)
    const headers = { upgrade: 'websocket' }
    expect((await request('/api/rooms/O0O0O0/socket', { headers })).status).toBe(404)
    const evil = { ...headers, origin: 'https://evil.test' }
    expect((await request(`/api/rooms/${code}/socket`, { headers: evil })).status).toBe(403)
  })

  it('says so when the room does not exist', async () => {
    const guest = await tab('ZZZZZZ', 'Ana')
    expect(await guest.until((m) => (m.type === 'end' ? m.reason : undefined))).toBe('gone')
    expect(await stateOf('ZZZZZZ')).toBeUndefined()
  })

  it('accepts a code typed in small letters', async () => {
    const code = await newRoom()
    const ana = await tab(code.toLowerCase(), 'Ana')
    expect((await ana.view('lobby')).players).toHaveLength(1)
  })

  it('asks an old tab to reload', async () => {
    const code = await newRoom()
    const ana = await tab(code, 'Ana')
    ana.send({ type: 'hello', v: 0, token: ana.token, name: 'Ana' })
    expect(await ana.until((m) => (m.type === 'end' ? m.reason : undefined))).toBe('old')
  })

  it('gives one connection one seat', async () => {
    const code = await newRoom()
    const ana = await tab(code, 'Ana')
    await ana.view('lobby')
    ana.send({ type: 'hello', v: 1, token: crypto.randomUUID(), name: 'Twin' })
    ana.send({ type: 'start' })
    await ana.until((m) => (m.type === 'refused' ? true : undefined))
    expect((await stateOf(code))?.players.map((p) => p.name)).toEqual(['Ana'])
  })

  it('ignores junk and messages before hello', async () => {
    const code = await newRoom()
    const ana = await tab(code, 'Ana')
    await ana.view('lobby')
    const seen = ana.got.length
    for (const junk of ['', '{', '[]', '{"type":"guess"}', '{"type":"boss"}', 'x'.repeat(5000)]) {
      ana.send(junk)
    }
    ana.send({ type: 'start' })
    expect(await ana.until((m) => (m.type === 'refused' ? m.problem : undefined), seen)).toEqual({
      kind: 'not-now',
    })
    expect(ana.got).toHaveLength(seen + 1)
  })
})

describe('a crowded or noisy room', () => {
  it('makes way for a player when silent connections fill it', async () => {
    const code = await newRoom()
    const ana = await tab(code, 'Ana')
    await ana.view('lobby')
    for (let i = 0; i < 40; i++) {
      const silent = await request(`/api/rooms/${code}/socket`, {
        headers: { upgrade: 'websocket' },
      })
      silent.webSocket?.accept()
    }
    const ben = await tab(code, 'Ben')
    expect((await ben.view('lobby')).players.map((p) => p.name)).toEqual(['Ana', 'Ben'])
  })

  it('neither stores nor announces a guess sent again', async () => {
    const { ana, ben } = await startedRoom()
    ana.send({ type: 'guess', round: 0, index: 0, word: 'crane' })
    await ben.until((m) => (m.type === 'view' && m.others[0]?.count === 1 ? true : undefined))
    const [mine, theirs] = [ana.got.length, ben.got.length]
    ana.send({ type: 'guess', round: 0, index: 0, word: 'crane' })
    expect((await ana.view('playing', mine)).board?.guesses).toEqual(['crane'])
    // Ben's own refusal comes after anything the room had sent him before it.
    ben.send({ type: 'next' })
    await ben.until((m) => (m.type === 'refused' ? true : undefined), theirs)
    expect(ben.got).toHaveLength(theirs + 1)
  })

  it('cuts off a flood of messages, and the player can come back', async () => {
    const { code, ana, ben } = await startedRoom()
    for (let i = 0; i < 50; i++) ana.send({ type: 'guess', round: 0, index: 0, word: 'crane' })
    await ben.until((m) => (m.type === 'view' && !m.players[0]?.here ? true : undefined))
    expect(ana.got.length).toBeLessThan(40)
    const back = await tab(code, 'Ana', ana.token)
    expect((await back.view('playing')).board?.guesses).toEqual(['crane'])
  })
})

describe('a live game', () => {
  it('plays a full round between two people', async () => {
    const { ana, ben, answer } = await startedRoom()
    ana.send({ type: 'guess', round: 0, index: 0, word: 'crane' })
    await ben.until((m) => (m.type === 'view' && m.others[0]?.count === 1 ? true : undefined))
    ana.send({ type: 'guess', round: 0, index: 1, word: answer })
    ben.send({ type: 'guess', round: 0, index: 0, word: answer })
    const reveal = await ben.view('reveal')
    expect(reveal.answer?.answer).toBe(answer)
    expect(reveal.table.map((row) => row.seat)).toEqual([1, 0])
    expect(reveal.others[0]?.guesses).toEqual(['crane', answer])
  })

  it('tells only the sender about a word that is not listed', async () => {
    const { ana, ben } = await startedRoom()
    const seen = ben.got.length
    ana.send({ type: 'guess', round: 0, index: 0, word: 'qqqqq' })
    expect(await ana.until((m) => (m.type === 'refused' ? m.problem : undefined))).toEqual({
      kind: 'unknown',
    })
    expect(ben.got).toHaveLength(seen)
  })

  it('sends nothing secret before the reveal', async () => {
    const { code, ana, ben, answer } = await startedRoom()
    ana.send({ type: 'guess', round: 0, index: 0, word: answer })
    await ben.until((m) => (m.type === 'view' && m.others[0]?.done ? true : undefined))
    const state = await stateOf(code)
    const sent = JSON.stringify(ben.got)
    for (const word of state?.words ?? []) expect(sent).not.toContain(word.answer)
    expect(sent).not.toContain('"no"')
    expect(sent).not.toContain(ana.token)
  })

  it('survives a refresh and a restart of the room', async () => {
    const { code, ana, ben } = await startedRoom()
    ana.send({ type: 'guess', round: 0, index: 0, word: 'crane' })
    await ben.until((m) => (m.type === 'view' && m.others[0]?.count === 1 ? true : undefined))
    ana.close()
    await ben.until((m) => (m.type === 'view' && m.players[0]?.here === false ? true : undefined))

    await evictDurableObject(stubOf(code))

    const back = await tab(code, 'Ana', ana.token)
    expect((await back.view('playing')).board?.guesses).toEqual(['crane'])
    const seen = ben.got.length
    ben.send({ type: 'guess', round: 0, index: 0, word: 'slate' })
    const view = await ben.until(
      (m) => (m.type === 'view' && m.board?.count === 1 ? m : undefined),
      seen,
    )
    expect(view.board?.guesses).toEqual(['slate'])
    expect(view.players.map((p) => p.here)).toEqual([true, true])
  })

  it('lets the newest tab take over the seat', async () => {
    const { code, ana, ben } = await startedRoom()
    const seen = ben.got.length
    const second = await tab(code, 'Ana', ana.token)
    await second.view('playing')
    expect(await ana.until((m) => (m.type === 'end' ? m.reason : undefined))).toBe('elsewhere')
    ben.send({ type: 'guess', round: 0, index: 0, word: 'slate' })
    const view = await ben.until(
      (m) => (m.type === 'view' && m.board?.count === 1 ? m : undefined),
      seen,
    )
    expect(view.players[0]?.here).toBe(true)
  })

  it('picks different words for each round, from the open puzzles', async () => {
    const { code } = await startedRoom()
    const words = (await stateOf(code))?.words ?? []
    expect(words).toHaveLength(3)
    expect(new Set(words.map((w) => w.answer)).size).toBe(3)
    for (const { answer, no } of words) expect(WORDS[no ?? -1]).toBe(answer)
  })

  it('uses dictionary words when the host chose them', async () => {
    const code = await newRoom({ ...CONFIG, words: 'easy', rounds: 5 })
    const ana = await tab(code, 'Ana')
    const ben = await tab(code, 'Ben')
    await ben.until((m) => (m.type === 'view' && m.players.length === 2 ? true : undefined))
    ana.send({ type: 'start' })
    await ana.view('countdown')
    const words = (await stateOf(code))?.words ?? []
    expect(words).toHaveLength(5)
    expect(words.every((word) => word.no === null)).toBe(true)
  })
})

describe('a phone that vanished', () => {
  it('counts as gone at the next alarm, and its player can return', async () => {
    const { code, ana, ben } = await startedRoom()
    await runInDurableObject(stubOf(code), async (room, ctx) => {
      const long = new Date(Date.now() - 200_000)
      const heard = vi.spyOn(ctx, 'getWebSocketAutoResponseTimestamp')
      heard.mockImplementation((socket) =>
        socket.deserializeAttachment()?.seat === 0 ? long : new Date(),
      )
      await room.alarm()
      heard.mockRestore()
    })
    const gone = await ben.until((m) =>
      m.type === 'view' && m.players.some((p) => !p.here) ? m : undefined,
    )
    expect(gone.players.map((p) => p.here)).toEqual([false, true])
    const back = await tab(code, 'Ana', ana.token)
    expect((await back.view('playing')).players.every((p) => p.here)).toBe(true)
  })
})

describe('a room nobody is in', () => {
  it('erases itself after five minutes', async () => {
    const code = await newRoom()
    await runInDurableObject(stubOf(code), (_, ctx) => {
      const state = ctx.storage.kv.get<RoomState>('state')
      if (!state) throw new Error('No room')
      ctx.storage.kv.put('state', { ...state, emptyAt: Date.now() - 5 * 60_000 })
    })
    expect(await runDurableObjectAlarm(stubOf(code))).toBe(true)
    expect(await stateOf(code)).toBeUndefined()
    const late = await tab(code, 'Ana')
    expect(await late.until((m) => (m.type === 'end' ? m.reason : undefined))).toBe('gone')
  })
})

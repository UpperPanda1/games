import { describe, expect, it } from 'vitest'
import {
  createRoom,
  nextAlarm,
  presence,
  type RoomEvent,
  type RoomState,
  type RoomWord,
  step,
} from '../src/room.ts'
import { seatFor } from '../src/room-people.ts'
import { tally, viewFor } from '../src/room-view.ts'

const WORDS: RoomWord[] = [
  { answer: 'zebra', no: 7001 },
  { answer: 'mango', no: 7002 },
  { answer: 'tulip', no: 7003 },
]
const T0 = 1_000_000
const SEC = 1000
const MIN = 60 * SEC
const list = { has: (word: string) => word !== 'qqqqq' }

/** A room on a clock that only moves when the test says so. */
function room(names: string[] = ['Ana', 'Ben']) {
  let state: RoomState = createRoom({ words: 'past', rounds: 3, seconds: 180, hard: false }, T0)
  let now = T0
  const send = (event: RoomEvent) => {
    const result = step(state, event, now, list)
    state = result.state
    return result.problem
  }
  const sim = {
    get state() {
      return state
    },
    get now() {
      return now
    },
    send,
    join: (name: string) => send({ type: 'join', token: `token-${name}`, name }),
    seat: (name: string) => seatFor(state, { token: `token-${name}` }) ?? -1,
    /** Someone with an account, whose id is the small name. */
    signIn: (name: string, token = `token-${name}`) =>
      send({
        type: 'join',
        token,
        name,
        account: { id: name.toLowerCase(), username: `${name}_1` },
      }),
    view: (name: string) => viewFor(state, sim.seat(name), now),
    /** Move the clock and let every alarm fire at its own time, as the real room does. */
    wait(ms: number) {
      const end = now + ms
      for (let alarm = nextAlarm(state, now); alarm !== null && alarm <= end; ) {
        now = alarm
        send({ type: 'tick' })
        alarm = nextAlarm(state, now)
      }
      now = end
      send({ type: 'tick' })
    },
    start: (name = names[0] ?? '') => send({ type: 'start', seat: sim.seat(name), words: WORDS }),
    guess(name: string, word: string, index = sim.board(name).length) {
      const round = state.phase.name === 'playing' ? state.phase.round : -1
      return send({ type: 'guess', seat: sim.seat(name), round, index, word })
    },
    board: (name: string) =>
      state.phase.name === 'playing' || state.phase.name === 'reveal'
        ? (state.boards[state.phase.round]?.[sim.seat(name)]?.guesses ?? [])
        : [],
    drop: (name: string) => send({ type: 'drop', seat: sim.seat(name) }),
    answer: () => (state.phase.name === 'playing' ? (WORDS[state.phase.round]?.answer ?? '') : ''),
  }
  for (const name of names) sim.join(name)
  return sim
}

function playing(names?: string[]) {
  const sim = room(names)
  sim.start()
  sim.wait(3 * SEC)
  return sim
}

describe('lobby', () => {
  it('makes the first player the host', () => {
    const sim = room()
    expect(sim.state.host).toBe(sim.seat('Ana'))
    expect(sim.view('Ben')).toMatchObject({ you: 1, host: 0, phase: { name: 'lobby' } })
  })

  it('keeps names apart', () => {
    const sim = room(['Ana'])
    sim.send({ type: 'join', token: 'other', name: 'ana' })
    expect(sim.view('Ana').players.map((p) => p.name)).toEqual(['Ana', 'ana 2'])
  })

  it('holds eight people', () => {
    const sim = room(['1', '2', '3', '4', '5', '6', '7', '8'])
    expect(sim.join('9')).toEqual({ kind: 'full' })
    expect(sim.join('8')).toBeNull()
  })

  it('starts only for the host, with two people connected', () => {
    const sim = room(['Ana'])
    expect(sim.start()).toEqual({ kind: 'not-now' })
    sim.join('Ben')
    expect(sim.start('Ben')).toEqual({ kind: 'not-now' })
    expect(sim.start('Ana')).toBeNull()
    expect(sim.state.phase).toEqual({ name: 'countdown', until: T0 + 3 * SEC })
  })

  it('frees a seat after three minutes away and passes the host on', () => {
    const sim = room()
    sim.drop('Ana')
    sim.wait(3 * MIN - 1)
    expect(sim.state.host).toBe(0)
    sim.wait(1)
    expect(sim.state.players.map((p) => p.name)).toEqual(['Ben'])
    expect(sim.state.host).toBe(sim.seat('Ben'))
  })

  it('starts with someone whose connection dropped a moment ago', () => {
    const sim = room(['Ana', 'Ben', 'Cleo'])
    sim.drop('Ben')
    sim.wait(5 * SEC)
    sim.start()
    sim.wait(5 * SEC)
    sim.join('Ben')
    expect(sim.view('Ben').board).toMatchObject({ guesses: [] })
  })

  it('leaves out someone who has left, and lets the host role settle', () => {
    const sim = room(['Ana', 'Ben', 'Cleo'])
    sim.send({ type: 'leave', seat: sim.seat('Ana') })
    expect(sim.start('Ben')).toBeNull()
    expect(sim.state.players.map((p) => p.name)).toEqual(['Ben', 'Cleo'])
    expect(sim.state.owner).toBe(sim.seat('Ben'))
  })

  it('gives a seat back to a returning player', () => {
    const sim = room()
    sim.drop('Ben')
    sim.wait(MIN)
    sim.join('Ben')
    expect(sim.state.players).toHaveLength(2)
    expect(sim.seat('Ben')).toBe(1)
  })
})

describe('a round', () => {
  it('starts after the countdown with the full time', () => {
    const sim = playing()
    expect(sim.state.phase).toEqual({ name: 'playing', round: 0, until: sim.now + 180 * SEC })
  })

  it('takes guesses and refuses bad ones without using a turn', () => {
    const sim = playing()
    expect(sim.guess('Ana', 'qqqqq')).toEqual({ kind: 'unknown' })
    expect(sim.guess('Ana', 'crane')).toBeNull()
    expect(sim.board('Ana')).toEqual(['crane'])
  })

  it('counts a guess sent twice once', () => {
    const sim = playing()
    sim.guess('Ana', 'crane', 0)
    expect(sim.guess('Ana', 'crane', 0)).toBeNull()
    expect(sim.guess('Ana', 'slate', 0)).toEqual({ kind: 'late' })
    expect(sim.board('Ana')).toEqual(['crane'])
  })

  it('refuses a guess that arrives after the deadline, even before the alarm', () => {
    const sim = playing()
    const until = sim.now + 180 * SEC
    const result = step(
      sim.state,
      { type: 'guess', seat: 0, round: 0, index: 0, word: 'zebra' },
      until,
      list,
    )
    expect(result.problem).toEqual({ kind: 'late' })
    expect(result.state.phase.name).toBe('reveal')
  })

  it('ends when everyone has finished', () => {
    const sim = playing()
    sim.guess('Ana', 'zebra')
    expect(sim.state.phase.name).toBe('playing')
    sim.guess('Ben', 'zebra')
    expect(sim.state.phase).toEqual({ name: 'reveal', round: 0, until: sim.now + 10 * SEC })
  })

  it('stops waiting for someone gone for a minute', () => {
    const sim = playing()
    sim.guess('Ana', 'zebra')
    sim.drop('Ben')
    sim.wait(MIN - 1)
    expect(sim.state.phase.name).toBe('playing')
    sim.wait(1)
    expect(sim.state.phase.name).toBe('reveal')
  })

  it('does not race through rounds when everyone is gone', () => {
    const sim = playing()
    sim.wait(2.5 * MIN)
    sim.drop('Ana')
    sim.drop('Ben')
    sim.wait(29 * SEC)
    expect(sim.state.phase).toMatchObject({ name: 'playing', round: 0 })
    sim.wait(20 * SEC)
    expect(sim.state.phase).toMatchObject({ name: 'reveal', round: 0 })
    sim.join('Ana')
    expect(sim.state.phase).toEqual({ name: 'reveal', round: 0, until: sim.now + 10 * SEC })
  })

  it('applies hard mode when the room uses it', () => {
    const sim = room()
    sim.state.config.hard = true
    sim.start()
    sim.wait(3 * SEC)
    sim.guess('Ana', 'extra') // zebra: r and a are right, e is near
    expect(sim.guess('Ana', 'crane')).toMatchObject({ kind: 'hard-place' })
  })
})

describe('coming and going', () => {
  it('restores the board after a refresh', () => {
    const sim = playing()
    sim.guess('Ana', 'crane')
    sim.drop('Ana')
    sim.wait(5 * SEC)
    sim.join('Ana')
    expect(sim.view('Ana').board).toMatchObject({ guesses: ['crane'], done: false })
  })

  it('lets a late arrival watch, then play from the next round', () => {
    const sim = playing()
    sim.join('Cleo')
    expect(sim.view('Cleo').board).toBeNull()
    expect(sim.guess('Cleo', 'crane')).toEqual({ kind: 'late' })
    sim.guess('Ana', 'zebra')
    sim.guess('Ben', 'zebra')
    sim.wait(10 * SEC)
    expect(sim.view('Cleo').board).toMatchObject({ guesses: [], done: false })
  })

  it('does not keep watchers waiting when all players of the round are gone', () => {
    const sim = playing()
    sim.join('Cleo')
    sim.join('Dev')
    sim.send({ type: 'leave', seat: sim.seat('Ana') })
    sim.send({ type: 'leave', seat: sim.seat('Ben') })
    expect(sim.state.phase.name).toBe('reveal')
    sim.wait(10 * SEC)
    expect(sim.view('Cleo').board).toMatchObject({ guesses: [] })
  })

  it('hands the host role over after 30 seconds and back on return', () => {
    const sim = playing(['Ana', 'Ben', 'Cleo'])
    sim.drop('Ana')
    sim.wait(30 * SEC - 1)
    expect(sim.state.host).toBe(0)
    sim.wait(1)
    expect(sim.state.host).toBe(sim.seat('Ben'))
    sim.join('Ana')
    expect(sim.state.host).toBe(0)
  })

  it('ends the game after the round when one player is left', () => {
    const sim = playing()
    sim.send({ type: 'leave', seat: sim.seat('Ben') })
    sim.guess('Ana', 'zebra')
    sim.wait(10 * SEC)
    expect(sim.state.phase).toEqual({ name: 'results', cutShort: true })
  })

  it('closes a minute after the last connection drops', () => {
    const sim = playing()
    sim.drop('Ana')
    sim.wait(MIN)
    sim.drop('Ben')
    sim.wait(MIN - 1)
    expect(sim.state.phase.name).not.toBe('closed')
    sim.wait(1)
    expect(sim.state.phase.name).toBe('closed')
    expect(nextAlarm(sim.state, sim.now)).toBeNull()
  })

  it('closes at once when everyone has pressed leave', () => {
    for (const sim of [room(), playing()]) {
      sim.send({ type: 'leave', seat: sim.seat('Ana') })
      expect(sim.state.phase.name).not.toBe('closed')
      sim.send({ type: 'leave', seat: sim.seat('Ben') })
      expect(sim.state.phase.name).toBe('closed')
    }
  })

  it('waits for someone whose connection dropped, when the others leave', () => {
    const sim = playing()
    sim.drop('Ana')
    sim.send({ type: 'leave', seat: sim.seat('Ben') })
    sim.join('Ana')
    expect(sim.view('Ana').board).not.toBeNull()
  })

  it('gives the host three minutes in the lobby, for sending the link', () => {
    const sim = room(['Ana'])
    sim.drop('Ana')
    sim.wait(3 * MIN - 1)
    expect(sim.state.phase.name).toBe('lobby')
    sim.wait(1)
    expect(sim.state.phase.name).toBe('closed')
  })

  it('closes a room nobody joined', () => {
    const sim = room([])
    sim.wait(3 * MIN)
    expect(sim.state.phase.name).toBe('closed')
  })
})

describe('the host in charge', () => {
  const remove = (sim: ReturnType<typeof room>, by: string, who: string) =>
    sim.send({ type: 'remove', seat: sim.seat(by), who: sim.seat(who) })
  const lock = (sim: ReturnType<typeof room>, by: string, locked: boolean) =>
    sim.send({ type: 'lock', seat: sim.seat(by), locked })

  it('removes a player for good, in the lobby and during a game', () => {
    for (const sim of [room(['Ana', 'Ben', 'Cleo']), playing(['Ana', 'Ben', 'Cleo'])]) {
      expect(remove(sim, 'Ana', 'Ben')).toBeNull()
      expect(sim.view('Ana').players.map((p) => p.name)).toEqual(['Ana', 'Cleo'])
      expect(sim.view('Ana').table.map((row) => row.seat)).not.toContain(1)
      expect(sim.join('Ben')).toEqual({ kind: 'removed' })
      expect(sim.state.players).toHaveLength(2)
    }
  })

  it('does not wait for a removed player', () => {
    const sim = playing(['Ana', 'Ben', 'Cleo'])
    sim.guess('Ana', 'zebra')
    sim.guess('Cleo', 'zebra')
    remove(sim, 'Ana', 'Ben')
    expect(sim.state.phase.name).toBe('reveal')
  })

  it('ends the game when removing leaves one player', () => {
    const sim = playing()
    remove(sim, 'Ana', 'Ben')
    sim.guess('Ana', 'zebra')
    sim.wait(10 * SEC)
    expect(sim.state.phase).toEqual({ name: 'results', cutShort: true })
  })

  it('knows a removed account in another browser', () => {
    const sim = room(['Ana'])
    sim.signIn('Ben')
    remove(sim, 'Ana', 'Ben')
    expect(sim.signIn('Ben', 'new-browser')).toEqual({ kind: 'removed' })
    expect(sim.join('Ben')).toEqual({ kind: 'removed' })
  })

  it('is the only one who can, and not against themselves or a seat that is not there', () => {
    const sim = room(['Ana', 'Ben', 'Cleo'])
    const refused = { kind: 'not-now' }
    expect(remove(sim, 'Ben', 'Cleo')).toEqual(refused)
    expect(remove(sim, 'Ana', 'Ana')).toEqual(refused)
    expect(remove(sim, 'Ana', 'Nobody')).toEqual(refused)
    expect(lock(sim, 'Ben', true)).toEqual(refused)
    expect(sim.state.players).toHaveLength(3)
  })

  it('stays with the one who removed the first host', () => {
    const sim = playing(['Ana', 'Ben', 'Cleo'])
    sim.drop('Ana')
    sim.wait(30 * SEC)
    expect(remove(sim, 'Ben', 'Ana')).toBeNull()
    expect([sim.state.host, sim.state.owner]).toEqual([sim.seat('Ben'), sim.seat('Ben')])
  })

  it('locks the room against new people, not against those who have a seat', () => {
    const sim = playing()
    expect(lock(sim, 'Ana', true)).toBeNull()
    expect(sim.view('Ben').locked).toBe(true)
    expect(sim.join('Cleo')).toEqual({ kind: 'locked' })
    sim.drop('Ben')
    sim.wait(5 * SEC)
    expect(sim.join('Ben')).toBeNull()
    lock(sim, 'Ana', false)
    expect(sim.join('Cleo')).toBeNull()
  })

  it('remembers only the latest removals, so that nobody can fill the memory', () => {
    const sim = room(['Ana'])
    for (let i = 0; i < 80; i++) {
      sim.join(`Bot${i}`)
      remove(sim, 'Ana', `Bot${i}`)
    }
    expect(sim.state.removed.length).toBeLessThanOrEqual(64)
    expect(sim.join('Bot79')).toEqual({ kind: 'removed' })
  })
})

describe('players with an account', () => {
  it('keep their seat on another device', () => {
    const sim = room(['Ana'])
    sim.signIn('Ben')
    sim.start()
    sim.wait(3 * SEC)
    sim.guess('Ben', 'crane')
    sim.signIn('Ben', 'phone')
    expect(sim.state.players).toHaveLength(2)
    expect(viewFor(sim.state, 1, sim.now).board?.guesses).toEqual(['crane'])
    expect(seatFor(sim.state, { token: 'phone' })).toBe(1)
  })

  it('get the account to their seat when they sign in later', () => {
    const sim = room()
    sim.signIn('Ben')
    expect(sim.state.players[1]).toMatchObject({ seat: 1, account: { id: 'ben' } })
    // Signed out since. The browser still has the seat.
    sim.join('Ben')
    expect(sim.state.players).toHaveLength(2)
    expect(sim.state.players[1]?.account?.id).toBe('ben')
  })

  it('do not get the seat of someone else who used the same browser', () => {
    const sim = room(['Ana'])
    sim.signIn('Ben', 'shared')
    sim.signIn('Cleo', 'shared')
    expect(sim.state.players.map((p) => p.account?.id)).toEqual([undefined, 'ben', 'cleo'])
    expect(seatFor(sim.state, { token: 'shared', account: { id: 'cleo' } })).toBe(2)
  })

  it('see the usernames of others with an account, and guests see none', () => {
    const sim = room(['Ana'])
    sim.signIn('Ben')
    sim.signIn('Cleo')
    expect(sim.view('Ben').players.map((p) => p.username)).toEqual([null, 'Ben_1', 'Cleo_1'])
    expect(sim.view('Ana').players.map((p) => p.username)).toEqual([null, null, null])
    expect(JSON.stringify(sim.view('Ben'))).not.toContain('"cleo"')
  })
})

describe('what friends hear about a room', () => {
  const signedIn = () => {
    const sim = room([])
    for (const name of ['Ana', 'Ben']) sim.signIn(name)
    sim.join('Guest')
    return sim
  }
  const now = (sim: ReturnType<typeof room>) => presence(sim.state, sim.now)

  it('counts everyone and names the accounts', () => {
    const sim = signedIn()
    expect(now(sim)).toEqual({
      accounts: ['ana', 'ben'],
      players: 3,
      locked: false,
      playing: false,
    })
    sim.start('Ana')
    expect(now(sim).playing).toBe(true)
  })

  it('does not change with every round', () => {
    const sim = signedIn()
    sim.start('Ana')
    const before = now(sim)
    sim.wait(5 * MIN)
    expect(sim.state.boards.length).toBeGreaterThan(1)
    expect(now(sim)).toEqual(before)
  })

  it('leaves out who has left at once, and who dropped after a while, with an alarm for it', () => {
    const sim = signedIn()
    sim.send({ type: 'leave', seat: sim.seat('Ben') })
    expect(now(sim).accounts).toEqual(['ana'])
    sim.drop('Ana')
    sim.wait(2 * MIN)
    expect(now(sim)).toMatchObject({ accounts: ['ana'], players: 2 })
    expect(nextAlarm(sim.state, sim.now)).toBe(sim.now + MIN)
    sim.wait(MIN)
    expect(now(sim)).toMatchObject({ accounts: [], players: 1 })
  })
})

describe('the tally of a game', () => {
  const finished = (names: string[], guests: string[] = []) => {
    const sim = room([])
    for (const name of names) sim.signIn(name)
    for (const name of guests) sim.join(name)
    sim.start(names[0])
    sim.wait(3 * SEC)
    return sim
  }

  it('counts a game for every account, and a win for the first place', () => {
    const sim = finished(['Ana', 'Ben'], ['Guest'])
    for (let i = 0; i < 3; i++) {
      expect(tally(sim.state)).toEqual([])
      if (i === 2) sim.signIn('Late')
      sim.guess('Ben', sim.answer())
      sim.wait(i < 2 ? 190 * SEC : 180 * SEC)
    }
    expect(sim.state.phase).toMatchObject({ name: 'reveal', round: 2 })
    expect(tally(sim.state)).toEqual([
      { account: 'ana', won: false },
      { account: 'ben', won: true },
    ])
  })

  it('needs two accounts, a whole game and a solved word', () => {
    const alone = finished(['Ana'], ['Tab', 'Tab2'])
    alone.wait(560 * SEC)
    expect(alone.state.phase).toMatchObject({ name: 'reveal', round: 2 })
    expect(tally(alone.state)).toEqual([])

    const early = finished(['Ana', 'Ben'])
    early.send({ type: 'leave', seat: early.seat('Ben') })
    early.guess('Ana', 'zebra')
    early.wait(10 * SEC)
    expect(early.state.phase).toEqual({ name: 'results', cutShort: true })
    expect(tally(early.state)).toEqual([])

    const nobody = finished(['Ana', 'Ben'])
    nobody.wait(560 * SEC)
    expect(tally(nobody.state).map((row) => row.won)).toEqual([false, false])
  })
})

describe('results', () => {
  function finished() {
    const sim = playing()
    // Round 1: Ana in 1 at once, Ben in 2. Round 2: Ben in 1. Round 3: nobody.
    sim.guess('Ana', 'zebra')
    sim.guess('Ben', 'crane')
    sim.guess('Ben', 'zebra')
    sim.wait(10 * SEC)
    sim.guess('Ben', 'mango')
    sim.wait(180 * SEC + 10 * SEC)
    sim.wait(180 * SEC)
    sim.wait(10 * SEC)
    return sim
  }

  it('ranks by points and counts a miss as seven guesses and the full time', () => {
    const sim = finished()
    expect(sim.state.phase).toEqual({ name: 'results', cutShort: false })
    expect(sim.view('Ana').table).toEqual([
      { seat: 1, place: 1, points: 699 + 599, solved: 2, guesses: 2 + 1 + 7, ms: 180_000 },
      { seat: 0, place: 2, points: 699, solved: 1, guesses: 1 + 7 + 7, ms: 360_000 },
    ])
  })

  it('shares a place when everything is level', () => {
    const sim = playing()
    for (let i = 0; i < 3; i++) sim.wait(190 * SEC)
    expect(sim.view('Ana').table.map((row) => row.place)).toEqual([1, 1])
  })

  it('leaves out someone who only arrived at the end', () => {
    const sim = finished()
    sim.join('Cleo')
    expect(sim.view('Cleo').table.map((row) => row.seat)).toEqual([1, 0])
    expect(sim.view('Cleo').players).toHaveLength(3)
  })

  it('starts a rematch with the same people and empty boards', () => {
    const sim = finished()
    expect(sim.start('Ana')).toBeNull()
    sim.wait(3 * SEC)
    expect(sim.view('Ana')).toMatchObject({
      phase: { name: 'playing', round: 0 },
      table: [
        { place: 1, points: 0 },
        { place: 1, points: 0 },
      ],
    })
    expect(sim.state.used).toHaveLength(6)
  })

  it('has room for new people when others have left, but never for more than eight', () => {
    const names = ['1', '2', '3', '4', '5', '6', '7', '8']
    const sim = playing(names)
    for (let i = 0; i < 3; i++) sim.wait(190 * SEC)
    expect(sim.state.phase.name).toBe('results')
    expect(sim.join('9')).toEqual({ kind: 'full' })
    sim.send({ type: 'leave', seat: sim.seat('8') })
    expect(sim.join('9')).toBeNull()
    expect(sim.join('8')).toEqual({ kind: 'full' })
    sim.start('1')
    expect(sim.state.players).toHaveLength(8)
  })

  it('lets the host skip the wait after a round', () => {
    const sim = playing()
    sim.guess('Ana', 'zebra')
    sim.guess('Ben', 'zebra')
    sim.send({ type: 'next', seat: sim.seat('Ben') })
    expect(sim.state.phase.name).toBe('reveal')
    sim.send({ type: 'next', seat: sim.seat('Ana') })
    expect(sim.state.phase).toMatchObject({ name: 'playing', round: 1 })
  })
})

describe('what each player may see', () => {
  const secrets = (text: string) =>
    WORDS.flatMap((word) => [word.answer, String(word.no)]).filter((secret) =>
      text.includes(secret),
    )

  it('never shows an answer or puzzle number before the reveal', () => {
    const sim = room()
    const check = () => {
      expect(secrets(JSON.stringify(sim.view('Ben')))).toEqual([])
    }
    check()
    sim.start()
    check()
    sim.wait(3 * SEC)
    check()
    sim.guess('Ben', 'crane')
    sim.guess('Ana', 'zebra')
    check()
    expect(sim.view('Ben').others).toEqual([
      { seat: 0, count: 1, done: true, marks: null, guesses: null, points: null },
    ])
  })

  it('hides the answer from someone who ran out of guesses', () => {
    const sim = playing()
    for (let i = 0; i < 6; i++) sim.guess('Ben', 'crane')
    expect(sim.view('Ben').board?.done).toBe(true)
    expect(secrets(JSON.stringify(sim.view('Ben')))).toEqual([])
  })

  it('shows colors but no letters of others once you have finished', () => {
    const sim = playing()
    sim.guess('Ana', 'crane')
    sim.guess('Ben', 'zebra')
    expect(sim.view('Ben').others[0]).toMatchObject({
      marks: [['absent', 'near', 'near', 'absent', 'near']],
      guesses: null,
    })
  })

  it('shows everything at the reveal', () => {
    const sim = playing()
    sim.guess('Ana', 'crane')
    sim.guess('Ana', 'zebra')
    sim.guess('Ben', 'zebra')
    expect(sim.view('Ben')).toMatchObject({
      answer: { answer: 'zebra', no: 7001 },
      board: { guesses: ['zebra'], points: 699 },
      others: [{ guesses: ['crane', 'zebra'], points: 599 }],
    })
  })

  it('never sends a seat token to anyone', () => {
    expect(JSON.stringify(playing().view('Ana'))).not.toContain('token-')
  })
})

describe('many random rooms', () => {
  // A small seeded generator keeps failures repeatable.
  const random = (seed: number) => () => {
    seed = (seed * 1_664_525 + 1_013_904_223) % 4_294_967_296
    return seed / 4_294_967_296
  }

  it('always finish, whatever people do', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const next = random(seed)
      const names = ['Ana', 'Ben', 'Cleo', 'Dev'].slice(0, 2 + Math.floor(next() * 3))
      const sim = playing(names)
      for (let i = 0; i < 400 && !['results', 'closed'].includes(sim.state.phase.name); i++) {
        const name = names[Math.floor(next() * names.length)] ?? 'Ana'
        const action = next()
        if (action < 0.15) sim.drop(name)
        else if (action < 0.4) sim.join(name)
        else if (action < 0.6) sim.guess(name, sim.answer())
        else if (action < 0.85) sim.guess(name, 'crane')
        else sim.wait(Math.floor(next() * 40) * SEC)

        const alarm = nextAlarm(sim.state, sim.now)
        // An empty room closes within a minute, and then nothing is due any more.
        if (!['results', 'closed'].includes(sim.state.phase.name))
          expect(alarm, `seed ${seed}`).toBeGreaterThan(sim.now)
        for (const boards of sim.state.boards) {
          for (const board of Object.values(boards)) expect(board.guesses.length).toBeLessThan(7)
        }
      }
      sim.wait(60 * MIN)
      expect(['results', 'closed'], `seed ${seed}`).toContain(sim.state.phase.name)
    }
  })
})

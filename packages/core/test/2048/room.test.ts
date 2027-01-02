import { describe, expect, it } from 'vitest'
import {
  createRoom2048,
  idsFor,
  nextAlarm2048,
  openGame2048,
  presence2048,
  type RoomConfig2048,
  type RoomEvent2048,
  type RoomState2048,
  step2048,
} from '../../src/2048/room.ts'
import { tally2048, viewFor2048 } from '../../src/2048/room-view.ts'
import { canMove2048, type Grid2048, highestTile, play2048 } from '../../src/2048/rules.ts'
import { seatFor } from '../../src/room-people.ts'

const T0 = 1_000_000
const SEC = 1000
const MIN = 60 * SEC
const HOUR = 60 * MIN
const DAY = 24 * HOUR

const RACE: RoomConfig2048 = { mode: 'race', tile: 7, rounds: 1 }
const TIME: RoomConfig2048 = { mode: 'time', minutes: 1, rounds: 3 }
const MOVES: RoomConfig2048 = { mode: 'moves', moves: 100, rounds: 1 }
const FIRST: RoomConfig2048 = { mode: 'long', end: 'first' }
const ALL: RoomConfig2048 = { mode: 'long', end: 'all' }

/** Moves that are all possible, until `stop` says so or nothing moves any more. */
function play(id: string, from: Grid2048, stop: (board: Grid2048, made: string) => boolean) {
  let board = from
  let made = ''
  while (!stop(board, made) && canMove2048(board.cells)) {
    for (const move of 'dlru') {
      const after = play2048(id, board, move)
      if (after.n === board.n) continue
      board = after
      made += move
      break
    }
  }
  return made
}

/** A room on a clock that only moves when the test says so. */
function room(config: RoomConfig2048, names: string[] = ['Ana', 'Ben']) {
  let state: RoomState2048 = createRoom2048(config, T0)
  let now = T0
  let games = 0
  const tallies: { account: string; won: boolean }[][] = []
  const send = (event: RoomEvent2048) => {
    const result = step2048(state, event, now)
    const tally = tally2048(state, result.state)
    if (tally.length > 0) tallies.push(tally)
    state = result.state
    return result.problem?.kind ?? null
  }
  const sim = {
    tallies,
    send,
    get state() {
      return state
    },
    get phase() {
      return state.phase.name
    },
    get now() {
      return now
    },
    join: (name: string) => send({ type: 'join', token: `token-${name}`, name }),
    signIn: (name: string) =>
      send({
        type: 'join',
        token: `token-${name}`,
        name,
        account: { id: name.toLowerCase(), username: `${name}_1` },
      }),
    seat: (name: string) => seatFor(state, { token: `token-${name}` }) ?? -1,
    drop: (name: string) => send({ type: 'drop', seat: sim.seat(name) }),
    leave: (name: string) => send({ type: 'leave', seat: sim.seat(name) }),
    end: (name: string) => send({ type: 'end', seat: sim.seat(name) }),
    watch: (name: string, on = true) => send({ type: 'watch', seat: sim.seat(name), on }),
    view: (name: string) => viewFor2048(state, sim.seat(name), now),
    board(name: string) {
      const board = state.boards.at(-1)?.[sim.seat(name)]
      if (!board) throw new Error(`${name} has no board`)
      return board
    },
    start(name = names[0] ?? '') {
      games++
      const ids = Array.from({ length: idsFor(config) }, (_, i) =>
        (games * 1000 + i).toString(16).padStart(16, 'a7'),
      )
      return send({ type: 'start', seat: sim.seat(name), ids })
    },
    lot(name: string, moves: string, more: { from?: number; score?: number; round?: number } = {}) {
      const { n, score } = sim.board(name)
      const round = 'round' in state.phase ? state.phase.round : -1
      const lot = { round, from: n, score, moves, ...more }
      return send({ type: 'moves', seat: sim.seat(name), ...lot })
    },
    /** Plays on until the board has this many points more, or is stuck. */
    earn(name: string, points: number) {
      const board = sim.board(name)
      const goal = board.score + points
      return sim.lot(
        name,
        play(board.id, board, ({ score }) => score >= goal),
      )
    },
    untilStuck: (name: string) => sim.earn(name, Number.POSITIVE_INFINITY),
    wait(ms: number) {
      const end = now + ms
      for (let alarm = nextAlarm2048(state, now); alarm !== null && alarm <= end; ) {
        now = alarm
        send({ type: 'tick' })
        alarm = nextAlarm2048(state, now)
      }
      now = end
      send({ type: 'tick' })
    },
  }
  for (const name of names) sim.join(name)
  return sim
}

function playing(config: RoomConfig2048, names?: string[]) {
  const sim = room(config, names)
  expect(sim.start()).toBeNull()
  sim.wait(3 * SEC)
  expect(sim.phase).toBe('playing')
  return sim
}

describe('lots of moves', () => {
  it('go on from the copy of the room', () => {
    const sim = playing(ALL)
    const { id } = sim.board('Ana')
    const moves = play(id, sim.board('Ana'), (board) => board.n >= 50)
    expect(sim.lot('Ana', moves.slice(0, 20))).toBeNull()
    expect(sim.lot('Ana', moves.slice(20))).toBeNull()
    expect(sim.board('Ana')).toMatchObject({ n: 50, state: 'open', last: moves.slice(20) })
    expect(sim.board('Ben').n).toBe(0)
  })

  it('are refused when they come twice, leave a gap or belong to another history', () => {
    const sim = playing(ALL)
    sim.earn('Ana', 40)
    const before = sim.board('Ana')
    expect(sim.lot('Ana', 'u', { from: 0, score: 0 })).toBe('behind')
    expect(sim.lot('Ana', 'u', { from: before.n + 1 })).toBe('behind')
    expect(sim.lot('Ana', 'u', { score: before.score + 4 })).toBe('behind')
    expect(sim.board('Ana')).toEqual(before)
  })

  it('end at the first move that is not possible', () => {
    const sim = playing(ALL)
    const board = sim.board('Ana')
    const good = play(board.id, board, (_, made) => made.length === 3)
    const after = play2048(board.id, board, good)
    const stuck = [...'udlr'].find((move) => play2048(board.id, after, move).n === after.n)
    if (!stuck) return
    sim.lot('Ana', `${good}${stuck}ddd`)
    expect(sim.board('Ana').n).toBe(3)
    expect(sim.lot('Ana', stuck)).toBe('behind')
  })

  it('belong to one round and to someone who plays', () => {
    const sim = playing(ALL)
    sim.join('Cleo')
    const lot = { type: 'moves', round: 0, from: 0, score: 0, moves: 'u' } as const
    expect(sim.send({ ...lot, seat: sim.seat('Cleo') })).toBe('late')
    expect(sim.lot('Ana', 'u', { round: 1 })).toBe('late')
  })

  it('give every board its own tiles', () => {
    const sim = playing(TIME, ['Ana', 'Ben', 'Cleo'])
    const ids = Object.values(sim.state.boards[0] ?? {}).map(({ id }) => id)
    expect(new Set(ids).size).toBe(3)
  })
})

describe('a race', () => {
  it('ends at once with the first who makes the tile', () => {
    const sim = playing(RACE)
    sim.earn('Ben', 100)
    const board = sim.board('Ana')
    sim.lot('Ana', `${play(board.id, board, ({ cells }) => highestTile(cells) >= 7)}dlru`)
    expect(sim.board('Ana').state).toBe('made')
    expect(highestTile(sim.board('Ana').cells)).toBe(7)
    expect(sim.phase).toBe('results')
    expect(sim.view('Ben').table[0]).toMatchObject({ seat: 0, place: 1, wins: 1 })
    expect(sim.view('Ben').others[0]?.won).toBe(true)
  })

  it('goes to the highest tile when all are stuck', () => {
    const sim = playing({ ...RACE, tile: 13 })
    sim.untilStuck('Ana')
    expect(sim.phase).toBe('playing')
    sim.untilStuck('Ben')
    expect(sim.phase).toBe('results')
    const rank = (name: string) => highestTile(sim.board(name).cells) * 1e6 + sim.board(name).score
    const winner = rank('Ana') > rank('Ben') ? 'Ana' : 'Ben'
    expect(sim.view('Ana').rounds[0]?.winners).toEqual([sim.seat(winner)])
  })
})

describe('a time game', () => {
  it('takes what was sent before the end, and nothing after it', () => {
    const sim = playing(TIME)
    sim.wait(MIN)
    expect(sim.phase).toBe('closing')
    expect(sim.earn('Ben', 20)).toBeNull()
    sim.wait(2.5 * SEC)
    expect(sim.phase).toBe('reveal')
    expect(sim.earn('Ana', 20)).toBe('late')
    expect(sim.view('Ana').table.map(({ seat, wins }) => [seat, wins])).toEqual([
      [1, 1],
      [0, 0],
    ])
  })

  it('closes on time even if the alarm is late', () => {
    const sim = playing(TIME)
    const late = step2048(sim.state, { type: 'tick' }, sim.now + MIN + 5 * SEC)
    expect(late.state.phase.name).toBe('reveal')
  })

  it('plays all rounds, then counts rounds won and points', () => {
    const sim = playing(TIME)
    for (const [round, winner] of ['Ana', 'Ben', 'Ben'].entries()) {
      expect(sim.state.phase).toMatchObject({ name: 'playing', round })
      sim.earn('Ana', winner === 'Ana' ? 300 : 20)
      sim.earn('Ben', winner === 'Ben' ? 60 : 20)
      sim.wait(MIN + 2.5 * SEC)
      if (round < 2) sim.wait(10 * SEC)
    }
    expect(sim.phase).toBe('results')
    const [first, second] = sim.view('Ana').table
    expect(first).toMatchObject({ seat: 1, wins: 2, place: 1 })
    expect(second).toMatchObject({ seat: 0, wins: 1, place: 2 })
    expect(second?.total).toBeGreaterThan(first?.total ?? 0)
    expect(sim.view('Ana').rounds.map(({ winners }) => winners)).toEqual([[0], [1], [1]])
  })

  it('has no winner without points, and two with the same', () => {
    const sim = playing(TIME)
    sim.wait(MIN + 2.5 * SEC)
    expect(sim.view('Ana').rounds[0]?.winners).toEqual([])
    const boards = sim.state.boards[0] ?? {}
    for (const board of Object.values(boards)) board.score = 8
    expect(sim.view('Ana').rounds[0]?.winners).toEqual([0, 1])
    expect(sim.view('Ana').table.map(({ place }) => place)).toEqual([1, 1])
  })

  it('does not wait for the clock when only absent players are left', () => {
    const sim = playing({ ...TIME, minutes: 10 })
    sim.untilStuck('Ana')
    sim.drop('Ben')
    sim.wait(MIN - 1)
    expect(sim.phase).toBe('playing')
    sim.wait(1)
    expect(sim.phase).not.toBe('playing')
  })

  it('goes a minute after the last one has', () => {
    const sim = playing({ ...TIME, minutes: 10 })
    sim.drop('Ana')
    sim.drop('Ben')
    sim.wait(MIN)
    expect(sim.phase).toBe('closed')
  })

  it('ends early when one player is left after a round', () => {
    const sim = playing(TIME)
    sim.drop('Ben')
    sim.wait(MIN + 13 * SEC)
    expect(sim.state.phase).toEqual({ name: 'results', cutShort: true })
  })
})

describe('the same number of moves', () => {
  it('ends when everyone has made them, whenever that is', () => {
    const sim = playing(MOVES)
    const all = (name: string) => {
      const board = sim.board(name)
      return sim.lot(
        name,
        play(board.id, board, ({ n }) => n >= 120),
      )
    }
    all('Ana')
    expect(sim.board('Ana')).toMatchObject({ n: 100, state: 'spent' })
    sim.drop('Ana')
    sim.wait(2 * DAY)
    expect(sim.phase).toBe('playing')
    all('Ben')
    expect(sim.phase).toBe('results')
  })
})

describe('a long game', () => {
  it('ends with the first who is stuck, and takes what is on its way', () => {
    const sim = playing(FIRST)
    sim.untilStuck('Ana')
    expect(sim.phase).toBe('closing')
    const score = sim.board('Ana').score
    sim.earn('Ben', score + 1)
    sim.wait(2.5 * SEC)
    expect(sim.phase).toBe('results')
  })

  it('goes on for the others when everyone may play to the end', () => {
    const sim = playing(ALL)
    sim.untilStuck('Ana')
    expect(sim.phase).toBe('playing')
    sim.untilStuck('Ben')
    expect(sim.phase).toBe('results')
  })

  it('cannot be won by giving up, which ends nothing for the others', () => {
    const sim = playing(FIRST, ['Ana', 'Ben', 'Cleo'])
    sim.earn('Ana', 500)
    sim.earn('Ben', 20)
    sim.leave('Ana')
    expect(sim.phase).toBe('playing')
    expect(sim.board('Ana').state).toBe('quit')
    sim.leave('Cleo')
    sim.wait(2.5 * SEC)
    expect(sim.phase).toBe('results')
    expect(sim.view('Ben').rounds[0]?.winners).toEqual([sim.seat('Ben')])
  })
})

describe('coming back', () => {
  it('finds the own board after days, and the room gone after a week', () => {
    const sim = playing(FIRST)
    sim.earn('Ana', 100)
    const board = sim.board('Ana')
    sim.drop('Ana')
    sim.drop('Ben')
    sim.wait(7 * DAY - 1)
    sim.join('Ana')
    expect(sim.view('Ana').board).toMatchObject({ id: board.id, cells: board.cells, n: board.n })
    sim.drop('Ana')
    sim.wait(7 * DAY - 1)
    expect(sim.phase).toBe('playing')
    sim.wait(1)
    expect(sim.phase).toBe('closed')
  })

  it('shows the results for a day to whoever was away', () => {
    const sim = playing(FIRST)
    sim.drop('Ben')
    sim.untilStuck('Ana')
    sim.wait(2.5 * SEC)
    sim.drop('Ana')
    sim.wait(DAY - 1)
    sim.join('Ben')
    expect(sim.view('Ben')).toMatchObject({ phase: { name: 'results' }, board: { seat: 1 } })
    sim.drop('Ben')
    sim.wait(DAY)
    expect(sim.phase).toBe('closed')
  })

  it('keeps nothing that everyone has given up', () => {
    const sim = playing(FIRST)
    sim.leave('Ana')
    sim.leave('Ben')
    expect(sim.phase).toBe('closed')
  })

  it('waits with the next round until two are there, then gives them a moment', () => {
    const sim = playing({ ...MOVES, rounds: 3 })
    sim.untilStuck('Ana')
    sim.untilStuck('Ben')
    expect(sim.phase).toBe('reveal')
    sim.drop('Ben')
    sim.wait(HOUR)
    expect(sim.phase).toBe('reveal')
    expect(sim.view('Ana').enough).toBe(false)
    sim.join('Ben')
    sim.wait(9 * SEC)
    expect(sim.phase).toBe('reveal')
    sim.wait(SEC)
    expect(sim.state.phase).toMatchObject({ name: 'playing', round: 1 })
  })

  it('lets the host stop waiting', () => {
    const sim = playing({ ...MOVES, rounds: 3 })
    sim.untilStuck('Ana')
    sim.untilStuck('Ben')
    sim.drop('Ben')
    sim.wait(MIN)
    expect(sim.send({ type: 'next', seat: 0 })).toBeNull()
    expect(sim.state.phase).toEqual({ name: 'results', cutShort: true })
  })
})

describe('ending a round for someone who does not come back', () => {
  it('goes by the last move, so that a forgotten tab holds nobody up', () => {
    const sim = playing(MOVES)
    sim.untilStuck('Ana')
    sim.wait(5 * MIN)
    sim.earn('Ben', 20)
    expect(sim.view('Ben').mayEndFrom).toBeNull()
    expect(sim.view('Ana').mayEndFrom).toBe(sim.now + 10 * MIN)
    sim.wait(10 * MIN - 1)
    expect(sim.end('Ana')).toBe('not-now')
    sim.wait(1)
    expect(sim.end('Ben')).toBe('not-now')
    expect(sim.end('Ana')).toBeNull()
    expect(sim.phase).toBe('closing')
  })

  it('takes a day in a long game, and for a stand-in', () => {
    for (const [config, host] of [
      [ALL, 'Ana'],
      [MOVES, 'Ben'],
    ] as const) {
      const sim = playing(config)
      if (host === 'Ben') sim.drop('Ana')
      sim.wait(MIN)
      sim.untilStuck(host)
      sim.wait(23 * HOUR)
      expect(sim.end(host)).toBe('not-now')
      sim.wait(HOUR)
      expect(sim.end(host)).toBeNull()
    }
  })

  it('is not a thing in time games', () => {
    const sim = playing({ ...TIME, minutes: 60 })
    sim.wait(30 * MIN)
    expect(sim.view('Ana').mayEndFrom).toBeNull()
    expect(sim.end('Ana')).toBe('not-now')
  })

  it('cannot be got round by a stand-in who removes the absent', () => {
    const sim = playing(ALL)
    sim.drop('Ana')
    sim.wait(MIN)
    expect(sim.state.host).toBe(1)
    expect(sim.send({ type: 'remove', seat: 1, who: 0 })).toBe('not-now')
    sim.join('Ana')
    expect(sim.send({ type: 'remove', seat: 0, who: 1 })).toBeNull()
    expect(sim.phase).toBe('closing')
  })
})

describe('joining and watching', () => {
  it('lets someone who comes late watch, then play the next round', () => {
    const sim = playing(TIME)
    sim.join('Cleo')
    const view = sim.view('Cleo')
    expect(view.board).toBeNull()
    expect(view.others).toHaveLength(2)
    sim.wait(MIN + 12.5 * SEC)
    expect(sim.view('Cleo').board).toMatchObject({ n: 0, state: 'open' })
    expect(sim.view('Cleo').table).toHaveLength(3)
  })

  it('has eight places to play and sixteen in all', () => {
    const names = Array.from({ length: 16 }, (_, i) => `P${i}`)
    const sim = room(TIME, names)
    expect(sim.state.players.filter((p) => p.watching).map((p) => p.seat)).toEqual([
      8, 9, 10, 11, 12, 13, 14, 15,
    ])
    expect(sim.join('Late')).toBe('full')
    expect(sim.watch('P9', false)).toBe('full')
    expect(sim.watch('P0')).toBeNull()
    expect(sim.watch('P9', false)).toBeNull()
    sim.start('P0')
    sim.wait(3 * SEC)
    expect(Object.keys(sim.state.boards[0] ?? {})).toEqual(['1', '2', '3', '4', '5', '6', '7', '9'])
  })

  it('needs two who play, and lets the host watch', () => {
    const sim = room(TIME, ['Ana', 'Ben', 'Cleo'])
    sim.watch('Ana')
    sim.watch('Ben')
    expect(sim.start()).toBe('not-now')
    sim.watch('Ben', false)
    expect(sim.start()).toBeNull()
  })

  it('takes someone out from the next round on, not out of this one', () => {
    const sim = playing(TIME, ['Ana', 'Ben', 'Cleo'])
    sim.watch('Cleo')
    expect(sim.earn('Cleo', 20)).toBeNull()
    sim.wait(MIN + 12.5 * SEC)
    expect(sim.view('Cleo').board).toBeNull()
  })

  it('forgets watchers who are gone for three minutes, and no player', () => {
    const sim = playing(ALL)
    sim.join('Cleo')
    sim.drop('Cleo')
    sim.drop('Ben')
    sim.wait(3 * MIN)
    expect(sim.state.players.map(({ name }) => name)).toEqual(['Ana', 'Ben'])
  })

  it('keeps new people out while the room is locked', () => {
    const sim = playing(ALL)
    sim.send({ type: 'lock', seat: 0, locked: true })
    expect(sim.join('Cleo')).toBe('locked')
    sim.drop('Ben')
    expect(sim.join('Ben')).toBeNull()
  })
})

describe('what someone sees', () => {
  it('has every board, but the numbers behind the tiles only for watchers', () => {
    const sim = playing(ALL, ['Ana', 'Ben'])
    sim.join('Cleo')
    sim.earn('Ben', 20)
    const ana = sim.view('Ana')
    expect(ana.board?.id).toBe(sim.board('Ana').id)
    expect(ana.others).toMatchObject([{ seat: 1, id: null, last: null }])
    expect(ana.others[0]?.cells).toEqual(sim.board('Ben').cells)
    const cleo = sim.view('Cleo')
    // By seat and not by score, or the list would change under the finger.
    expect(cleo.others.map(({ seat }) => seat)).toEqual([0, 1])
    expect(cleo.others[1]).toMatchObject({
      id: sim.board('Ben').id,
      last: sim.board('Ben').last,
    })
    sim.untilStuck('Ana')
    expect(sim.view('Ana').others[0]?.id).toBe(sim.board('Ben').id)
  })

  it('never has a number of a later round, a token or an account id', () => {
    const sim = playing(TIME)
    sim.signIn('Ana')
    sim.earn('Ana', 20)
    const sent: string[] = []
    for (let i = 0; i < 90; i++) {
      for (const name of ['Ana', 'Ben']) {
        const text = JSON.stringify(sim.view(name))
        const round = sim.state.boards.length
        for (const id of sim.state.ids.slice(round * 8)) expect(text).not.toContain(id)
        sent.push(text)
      }
      sim.wait(SEC)
    }
    expect(sent.join()).not.toMatch(/token|"ana"/)
  })

  it('has usernames only for those with an account', () => {
    const sim = room(ALL, [])
    sim.signIn('Ana')
    sim.signIn('Ben')
    sim.join('Guest')
    expect(sim.view('Ana').players.map((p) => p.username)).toEqual(['Ana_1', 'Ben_1', null])
    expect(sim.view('Guest').players.map((p) => p.username)).toEqual([null, null, null])
  })
})

describe('what the database hears', () => {
  it('counts a game once for every account that moved, and nobody can spoil a win', () => {
    const sim = room(FIRST, [])
    for (const name of ['Ana', 'Ben', 'Cleo']) sim.signIn(name)
    sim.start('Ana')
    sim.wait(3 * SEC)
    sim.earn('Ana', 100)
    sim.earn('Ben', 20)
    sim.leave('Ben')
    sim.leave('Cleo')
    sim.wait(3 * SEC)
    sim.wait(DAY)
    expect(sim.tallies).toEqual([
      [
        { account: 'ana', won: true },
        { account: 'ben', won: false },
      ],
    ])
  })

  it('counts nothing for a game that was cut short or had one account', () => {
    const sim = room(TIME, [])
    sim.signIn('Ana')
    sim.join('Ben')
    sim.start('Ana')
    sim.wait(3 * SEC)
    for (let i = 0; i < 3; i++) {
      sim.earn('Ana', 20)
      sim.wait(MIN + 12.5 * SEC)
    }
    expect(sim.phase).toBe('results')
    expect(sim.tallies).toEqual([])
  })

  it('lists a game without a clock for those who can come back to it', () => {
    const sim = room(ALL, [])
    for (const name of ['Ana', 'Ben']) sim.signIn(name)
    sim.join('Guest')
    expect(openGame2048(sim.state)).toBeNull()
    sim.start('Ana')
    sim.wait(3 * SEC)
    const accounts = ['ana', 'ben'].map((id) => ({ id, gone: false }))
    const open = { accounts, config: ALL, players: 3, decided: false, until: 0 }
    expect(openGame2048(sim.state)).toEqual(open)
    for (const name of ['Ana', 'Ben', 'Guest']) sim.drop(name)
    expect(openGame2048(sim.state)?.until).toBe(sim.now + 7 * DAY)
    sim.join('Ana')
    sim.leave('Ben')
    expect(openGame2048(sim.state)).toMatchObject({
      accounts: [accounts[0], { id: 'ben', gone: true }],
      players: 2,
    })
    expect(openGame2048(playing(TIME).state)).toBeNull()
  })

  it('tells friends who is there now', () => {
    const sim = room(ALL, [])
    sim.signIn('Ana')
    sim.join('Ben')
    sim.start('Ana')
    expect(presence2048(sim.state, sim.now)).toMatchObject({ accounts: ['ana'], playing: true })
    sim.drop('Ana')
    sim.wait(MIN)
    expect(presence2048(sim.state, sim.now)).toMatchObject({ accounts: [], players: 1 })
  })

  it('forgets a deleted account everywhere', () => {
    const sim = room(ALL, [])
    sim.signIn('Ana')
    sim.signIn('Ben')
    sim.start('Ana')
    sim.wait(3 * SEC)
    sim.drop('Ben')
    sim.send({ type: 'forget', account: 'ben' })
    expect(JSON.stringify(sim.state)).not.toMatch(/ben/i)
    expect(sim.state.boards[0]?.[1]?.state).toBe('quit')
  })
})

describe('what a second reader found', () => {
  it('leaves the room to a present host when the first one is gone, not to a newcomer', () => {
    const sim = room(ALL, ['Ana', 'Ben', 'Cleo'])
    sim.watch('Ana')
    sim.start()
    sim.wait(3 * SEC)
    sim.drop('Ana')
    sim.wait(3 * MIN)
    expect(sim.state).toMatchObject({ host: 1, owner: 1 })
    sim.join('Dora')
    sim.drop('Dora')
    sim.join('Dora')
    expect(sim.state).toMatchObject({ host: 1, owner: 1 })
  })

  it('protects a finished board from a stand-in until the results', () => {
    const sim = playing(ALL)
    sim.untilStuck('Ana')
    sim.drop('Ana')
    sim.wait(MIN)
    expect(sim.send({ type: 'remove', seat: 1, who: 0 })).toBe('not-now')
    sim.untilStuck('Ben')
    expect(sim.send({ type: 'remove', seat: 1, who: 0 })).toBeNull()
  })

  it('lets only the first host stop waiting between rounds at once', () => {
    const sim = playing({ ...MOVES, rounds: 3 })
    sim.untilStuck('Ana')
    sim.untilStuck('Ben')
    sim.drop('Ana')
    sim.wait(HOUR)
    expect(sim.send({ type: 'next', seat: 1 })).toBe('not-now')
    sim.wait(DAY)
    expect(sim.view('Ben').mayEndFrom).toBeLessThanOrEqual(sim.now)
    expect(sim.send({ type: 'next', seat: 1 })).toBeNull()
    expect(sim.phase).toBe('results')
  })

  it('says the same about the next round as it does, when a line blinks', () => {
    const sim = playing(TIME)
    sim.wait(MIN + 3 * SEC)
    sim.drop('Ben')
    expect(sim.view('Ana')).toMatchObject({ enough: true, mayEndFrom: null })
    sim.wait(10 * SEC)
    expect(sim.phase).toBe('playing')
  })

  it('gives the place of someone who left to a watcher', () => {
    const sim = playing(
      TIME,
      Array.from({ length: 9 }, (_, i) => `P${i}`),
    )
    expect(sim.view('P8').full).toBe(true)
    sim.leave('P7')
    expect(sim.view('P8').full).toBe(false)
    expect(sim.watch('P8', false)).toBeNull()
  })

  it('lets someone watch who comes back to find the place taken', () => {
    const names = Array.from({ length: 8 }, (_, i) => `P${i}`)
    const sim = playing({ ...TIME, rounds: 1 }, names)
    sim.wait(MIN + 3 * SEC)
    expect(sim.phase).toBe('results')
    sim.drop('P7')
    sim.wait(2 * MIN)
    sim.join('New')
    sim.join('P7')
    const watching = (name: string) =>
      sim.state.players.find((player) => player.name === name)?.watching
    expect([watching('New'), watching('P7')]).toEqual([false, true])
  })

  it('has no winner who gave up the last round, whatever they won before', () => {
    const sim = room({ ...MOVES, rounds: 3 }, [])
    sim.signIn('Ana')
    sim.signIn('Ben')
    sim.start('Ana')
    sim.wait(3 * SEC)
    for (let round = 0; round < 2; round++) {
      sim.untilStuck('Ana')
      sim.leave('Ben')
      sim.wait(3 * SEC)
      sim.signIn('Ben')
      sim.wait(10 * SEC)
    }
    sim.earn('Ben', 20)
    sim.leave('Ana')
    sim.wait(3 * SEC)
    expect(sim.view('Ben').table.map(({ seat, place, wins }) => [seat, place, wins])).toEqual([
      [1, 1, 1],
      [0, 2, 2],
    ])
    expect(sim.tallies.at(-1)).toEqual([
      { account: 'ana', won: false },
      { account: 'ben', won: true },
    ])
  })
})

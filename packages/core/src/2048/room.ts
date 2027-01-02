import {
  absences,
  admit,
  clearAway,
  clearSeats,
  connected,
  drop,
  emptyUntil,
  isAway,
  LATE,
  LOBBY_SEAT_KEPT,
  leave,
  lock,
  MAX_PLAYERS,
  MIN_PLAYERS,
  NOT_NOW,
  nextOf,
  noPeople,
  type PeopleEvent,
  type PeopleProblem,
  type Presence,
  presenceOf,
  type RoomPeople,
  type RoomPlayer,
  remove,
  replaceHost,
  seatFor,
} from '../room-people.ts'
import {
  canMove2048,
  type Grid2048,
  highestTile,
  MOST_MOVES_2048,
  play2048,
  start2048,
} from './rules.ts'

/** Levels: 7 is the tile of 128, 11 that of 2048. */
export const RACE_TILES = [7, 8, 9, 10, 11, 12, 13] as const
export const ROUNDS_2048 = [1, 3, 5] as const
export const MOVE_LIMITS = [100, 200, 300, 500] as const
export const MOST_MINUTES = 60
/** Players and watchers together. */
export const MAX_PEOPLE_2048 = 16
/** What one lot of moves holds at most. */
export const LOT_2048 = 500

const SECOND = 1000
const MINUTE = 60 * SECOND
const DAY = 24 * 60 * MINUTE
const COUNTDOWN = 3 * SECOND
const REVEAL = 10 * SECOND
/** For moves that are still on their way when a round ends. */
const LAST_CALL = 2.5 * SECOND
const CLOSE_AFTER = MINUTE
const UNDECIDED_KEPT = 7 * DAY
const RESULTS_KEPT = DAY
/** How long no open board may have moved before the host can end a round without a clock. */
const IDLE = 10 * MINUTE
const LONG_IDLE = DAY

type Rounds = (typeof ROUNDS_2048)[number]

export type RoomConfig2048 =
  | { mode: 'race'; tile: (typeof RACE_TILES)[number]; rounds: Rounds }
  | { mode: 'time'; minutes: number; rounds: Rounds }
  | { mode: 'moves'; moves: (typeof MOVE_LIMITS)[number]; rounds: Rounds }
  /** Goes on until the first player is stuck, or until all are. */
  | { mode: 'long'; end: 'first' | 'all' }

export type RoomPhase2048 =
  | { name: 'lobby' }
  | { name: 'countdown'; until: number }
  | { name: 'playing'; round: number; until: number | null }
  /** Nobody can move any more, and the room takes what was sent before. */
  | { name: 'closing'; round: number; until: number }
  | { name: 'reveal'; round: number; until: number }
  | { name: 'results'; cutShort: boolean }
  | { name: 'closed' }

export interface Player2048 extends RoomPlayer {
  /** Only wants to watch, from the next round on. */
  watching: boolean
}

export interface RoomBoard2048 extends Grid2048 {
  /** The number that its tiles follow from. Every board has its own. */
  id: string
  /** `made`: has the tile of the race. `spent`: no moves left to make. */
  state: 'open' | 'stuck' | 'made' | 'spent' | 'quit'
  movedAt: number
  /** The last moves that came, for those who watch. */
  last: string
}

export interface RoomState2048 extends RoomPeople<Player2048> {
  config: RoomConfig2048
  phase: RoomPhase2048
  /** Numbers for the boards of this game, one for each place in each round. */
  ids: string[]
  /** One record per round, keyed by seat. */
  boards: Record<number, RoomBoard2048>[]
}

export type RoomEvent2048 =
  | PeopleEvent
  /** `ids`: as many as `idsFor` says. */
  | { type: 'start'; seat: number; ids: string[] }
  | { type: 'moves'; seat: number; round: number; from: number; score: number; moves: string }
  | { type: 'watch'; seat: number; on: boolean }
  /** On with the next round, or with the results when nobody is there to play it. */
  | { type: 'next'; seat: number }
  /** Ends a round without a clock as it stands. */
  | { type: 'end'; seat: number }
  | { type: 'remove'; seat: number; who: number }
  | { type: 'forget'; account: string }

export type RoomProblem2048 =
  | PeopleProblem
  /** The lot does not begin where this room's copy of the board stands. */
  | { kind: 'behind' }

export interface StepResult2048 {
  state: RoomState2048
  problem: RoomProblem2048 | null
}

export function createRoom2048(config: RoomConfig2048, now: number): RoomState2048 {
  return { ...noPeople(now), config, phase: { name: 'lobby' }, ids: [], boards: [] }
}

export const roundsOf = (config: RoomConfig2048): number =>
  config.mode === 'long' ? 1 : config.rounds

export const idsFor = (config: RoomConfig2048): number => roundsOf(config) * MAX_PLAYERS

/** Games without a clock wait for their players. */
export const isPatient = (config: RoomConfig2048): boolean => config.mode !== 'time'

/** Old state and one event in, new state out, as in `step` for word rooms. */
export function step2048(before: RoomState2048, event: RoomEvent2048, now: number): StepResult2048 {
  const state = structuredClone(before)
  settle(state, now)
  const problem = state.phase.name === 'closed' ? NOT_NOW : apply(state, event, now)
  settle(state, now)
  return { state, problem }
}

function apply(state: RoomState2048, event: RoomEvent2048, now: number): RoomProblem2048 | null {
  switch (event.type) {
    case 'join':
      return join(state, event, now)
    case 'drop':
      return drop(state, event.seat, now)
    case 'leave': {
      const board = openBoard(state, event.seat)
      if (board) board.state = 'quit'
      return leave(state, event.seat, now)
    }
    case 'start':
      return start(state, event, now)
    case 'moves':
      return moves(state, event, now)
    case 'watch':
      return watch(state, event, now)
    case 'next':
      return next(state, event.seat, now)
    case 'end': {
      const from = event.seat === state.host ? mayEndFrom(state, now) : null
      if (from === null || now < from || state.phase.name !== 'playing') return NOT_NOW
      endRound(state, state.phase.round, now)
      return null
    }
    case 'remove':
      return removePlayer(state, event)
    case 'lock':
      return lock(state, event)
    case 'forget':
      return forget(state, event.account, now)
    case 'tick':
      return null
    default:
      return event satisfies never
  }
}

type Boards = Record<number, RoomBoard2048>

/** The boards of the round that is under way, or null between rounds. */
export function boardsNow({ phase, boards }: RoomState2048): Boards | null {
  const live = phase.name === 'playing' || phase.name === 'closing'
  return live ? (boards[phase.round] ?? {}) : null
}

function openBoard(state: RoomState2048, seat: number): RoomBoard2048 | undefined {
  const board = boardsNow(state)?.[seat]
  return board?.state === 'open' ? board : undefined
}

/** Whether someone has had a board in this game, and so keeps the seat until it is over. */
const hasPlayed = ({ boards }: RoomState2048, seat: number) => boards.some((round) => round[seat])

/** Those who have one of the eight places. Someone with a board keeps it while away. */
function playersNow(state: RoomState2048, now: number): Player2048[] {
  const inGame = state.phase.name !== 'results'
  return state.players.filter(
    (p) =>
      !p.watching && p.goneAt !== 0 && (!isAway(p, now) || (inGame && hasPlayed(state, p.seat))),
  )
}

/** Whether all eight places are taken, for anyone but `seat`. */
export const isFull = (state: RoomState2048, now: number, seat?: number): boolean =>
  playersNow(state, now).filter((player) => player.seat !== seat).length >= MAX_PLAYERS

function join(
  state: RoomState2048,
  event: Extract<RoomEvent2048, { type: 'join' }>,
  now: number,
): PeopleProblem | null {
  const inGame = state.phase.name !== 'lobby' && state.phase.name !== 'results'
  const stood = state.phase.name === 'reveal' && now > state.phase.until
  const problem = admit(state, event, now, {
    fits: (others) =>
      others.filter((p) => !isAway(p, now) || (inGame && hasPlayed(state, p.seat))).length <
      MAX_PEOPLE_2048,
    make: (player) => ({ ...player, watching: false }),
  })
  if (problem) return problem
  const player = state.players.find((p) => p.seat === seatFor(state, event))
  // Someone may have taken the place while this one was away. A board of this game keeps it.
  if (player && !(inGame && hasPlayed(state, player.seat)) && isFull(state, now, player.seat)) {
    player.watching = true
  }
  // A game that stood still gives those who come back a moment to look.
  if (stood && state.phase.name === 'reveal') state.phase.until = now + REVEAL
  return null
}

function watch(
  state: RoomState2048,
  { seat, on }: { seat: number; on: boolean },
  now: number,
): PeopleProblem | null {
  const player = state.players.find((p) => p.seat === seat)
  if (!player) return NOT_NOW
  if (!on && player.watching && isFull(state, now)) return { kind: 'full' }
  player.watching = on
  return null
}

function removePlayer(
  state: RoomState2048,
  event: { seat: number; who: number },
): PeopleProblem | null {
  // Or a stand-in for the host could win by sending the others away while they sleep.
  const over = state.phase.name === 'results'
  const guarded = isPatient(state.config) && !over && hasPlayed(state, event.who)
  if (guarded && event.seat !== state.owner) return NOT_NOW
  const problem = remove(state, event)
  if (!problem) for (const round of state.boards) delete round[event.who]
  return problem
}

/** The account is gone. Its name must not stay behind for days. */
function forget(state: RoomState2048, account: string, now: number): null {
  for (const player of state.players) {
    if (player.account?.id !== account) continue
    const board = openBoard(state, player.seat)
    if (board) board.state = 'quit'
    Object.assign(player, { account: null, name: 'Deleted player', token: `gone-${player.seat}` })
    leave(state, player.seat, now)
  }
  state.removed = state.removed.filter((id) => id !== account)
  return null
}

function start(
  state: RoomState2048,
  { seat, ids }: { seat: number; ids: string[] },
  now: number,
): PeopleProblem | null {
  const ready = state.phase.name === 'lobby' || state.phase.name === 'results'
  const players = connected(state).filter((player) => !player.watching)
  if (!ready || seat !== state.host || players.length < MIN_PLAYERS) return NOT_NOW
  clearAway(state, now)
  state.ids = ids
  state.boards = []
  state.phase = { name: 'countdown', until: now + COUNTDOWN }
  return null
}

function startRound(state: RoomState2048, round: number, now: number): void {
  const { config } = state
  const patient = isPatient(config)
  const places = state.players
    .filter((p) => !p.watching && (patient ? p.goneAt !== 0 : !isAway(p, now)))
    .slice(0, MAX_PLAYERS)
  state.boards[round] = Object.fromEntries(
    places.map(({ seat }, place): [number, RoomBoard2048] => {
      const id = state.ids[round * MAX_PLAYERS + place] ?? ''
      return [seat, { ...start2048(id), id, state: 'open', movedAt: now, last: '' }]
    }),
  )
  const until = config.mode === 'time' ? now + config.minutes * MINUTE : null
  state.phase = { name: 'playing', round, until }
}

function moves(
  state: RoomState2048,
  { seat, round, from, score, moves }: Extract<RoomEvent2048, { type: 'moves' }>,
  now: number,
): RoomProblem2048 | null {
  const { phase, config } = state
  if ((phase.name !== 'playing' && phase.name !== 'closing') || phase.round !== round) return LATE
  const board = state.boards[round]?.[seat]
  if (board?.state !== 'open') return LATE
  if (from !== board.n || score !== board.score) return { kind: 'behind' }
  const most = config.mode === 'moves' ? config.moves : MOST_MOVES_2048
  const goal = config.mode === 'race' ? config.tile : 0
  const after = play2048(board.id, board, moves, { most, goal })
  if (after.n === board.n) return { kind: 'behind' }
  const made = goal > 0 && highestTile(after.cells) >= goal
  Object.assign(board, after, {
    last: moves.slice(0, after.n - from),
    movedAt: now,
    state: made ? 'made' : after.n >= most ? 'spent' : canMove2048(after.cells) ? 'open' : 'stuck',
  })
  return null
}

function next(state: RoomState2048, seat: number, now: number): PeopleProblem | null {
  if (state.phase.name !== 'reveal' || seat !== state.host) return NOT_NOW
  if (enoughToGoOn(state, now)) state.phase.until = now
  else {
    const from = mayEndFrom(state, now)
    if (from === null || now < from) return NOT_NOW
    state.phase = { name: 'results', cutShort: true }
  }
  return null
}

/** Whether two are there to play the next round. */
export function enoughToGoOn(state: RoomState2048, now: number): boolean {
  const there = state.players.filter(
    (p) => !p.watching && (isPatient(state.config) ? p.goneAt === null : !isAway(p, now)),
  )
  return there.length >= MIN_PLAYERS
}

/**
 * From when on the host may end what is under way, or null if it ends by itself. A round goes by
 * its last move and not by the connection, or a forgotten tab would hold everyone up. Between two
 * rounds it is the game that ends, because nobody is there to play the next one.
 */
export function mayEndFrom(state: RoomState2048, now: number): number | null {
  const { phase, config, host, owner } = state
  if (phase.name === 'reveal') {
    if (!isPatient(config) || enoughToGoOn(state, now)) return null
    return phase.until + (host === owner ? 0 : LONG_IDLE)
  }
  if (phase.name !== 'playing' || phase.until !== null) return null
  const open = Object.values(state.boards[phase.round] ?? {}).filter((b) => b.state === 'open')
  const idle = config.mode === 'long' || host !== owner ? LONG_IDLE : IDLE
  return Math.max(...open.map(({ movedAt }) => movedAt)) + idle
}

/** Applies everything the clock has made due. Each pass changes one thing until nothing is due. */
function settle(state: RoomState2048, now: number): void {
  while (settleOne(state, now));
}

function settleOne(state: RoomState2048, now: number): boolean {
  const { phase } = state
  if (phase.name === 'closed') return false
  const closing = closesAt(state)
  if (closing !== null && now >= closing) {
    state.phase = { name: 'closed' }
    return true
  }
  clearSeats(state, now, ({ seat }) => hasPlayed(state, seat))
  if (replaceHost(state, now, phase.name === 'lobby')) return true

  switch (phase.name) {
    case 'lobby':
    case 'results':
      return false
    case 'countdown':
      if (now < phase.until) return false
      startRound(state, 0, now)
      return true
    case 'playing': {
      const timeUp = phase.until !== null && now >= phase.until
      if (!timeUp && !isDecided(state, phase.round, now)) return false
      endRound(state, phase.round, timeUp && phase.until !== null ? phase.until : now)
      return true
    }
    case 'closing':
      if (now < phase.until && Object.values(boardsNow(state) ?? {}).some(isOpen)) return false
      finishRound(state, phase.round, now)
      return true
    case 'reveal':
      // Without a clock the next round waits until two are there to play it.
      if (now < phase.until || state.emptyAt !== null) return false
      if (!enoughToGoOn(state, now)) {
        if (isPatient(state.config)) return false
        state.phase = { name: 'results', cutShort: true }
      } else startRound(state, phase.round + 1, now)
      return true
    default:
      return phase satisfies never
  }
}

const isOpen = ({ state }: RoomBoard2048) => state === 'open'

function isDecided(state: RoomState2048, round: number, now: number): boolean {
  const { config } = state
  const boards = Object.values(state.boards[round] ?? {})
  if (!boards.some(isOpen)) return true
  // Whoever is the only one left has won.
  if (boards.filter((board) => board.state !== 'quit').length < MIN_PLAYERS) return true
  switch (config.mode) {
    case 'race':
      return boards.some((board) => board.state === 'made')
    case 'long':
      return config.end === 'first' && boards.some((board) => board.state === 'stuck')
    case 'time': {
      // Nobody has to wait for the clock only because of someone who is away.
      const open = state.players.filter((p) => state.boards[round]?.[p.seat]?.state === 'open')
      return state.emptyAt === null && open.every((player) => isAway(player, now))
    }
    case 'moves':
      return false
    default:
      return config satisfies never
  }
}

/** Ends the moving. What was sent before that still counts, except when a race has been won. */
function endRound(state: RoomState2048, round: number, now: number): void {
  const boards = Object.values(state.boards[round] ?? {})
  if (boards.some((board) => board.state === 'made')) finishRound(state, round, now)
  else state.phase = { name: 'closing', round, until: now + LAST_CALL }
}

/** The results show the last round, so it has no pause of its own. */
function finishRound(state: RoomState2048, round: number, now: number): void {
  const last = round + 1 >= roundsOf(state.config)
  state.phase = last
    ? { name: 'results', cutShort: false }
    : { name: 'reveal', round, until: now + REVEAL }
}

/** How long a room without anyone in it stays. */
function keptFor({ phase, config }: RoomState2048): number {
  if (phase.name === 'lobby') return LOBBY_SEAT_KEPT
  if (!isPatient(config)) return CLOSE_AFTER
  return phase.name === 'results' ? RESULTS_KEPT : UNDECIDED_KEPT
}

const closesAt = (state: RoomState2048) => emptyUntil(state, keptFor(state))

/** The next moment at which the clock alone changes something, or null if it never does. */
export function nextAlarm2048(state: RoomState2048, now: number): number | null {
  const { phase } = state
  if (phase.name === 'closed') return null
  const times = absences(state, phase.name === 'lobby')
  const closing = closesAt(state)
  if (closing !== null) times.push(closing)
  if ('until' in phase && phase.until !== null) times.push(phase.until)
  return nextOf(times, now)
}

export function presence2048(state: RoomState2048, now: number): Presence {
  const { name } = state.phase
  const still = name === 'closed' || name === 'lobby' || name === 'results'
  return presenceOf(state, still ? name : 'playing', now)
}

/** A game without a clock, for the list of those who can come back to it. */
export interface OpenGame2048 {
  /**
   * The accounts that have played in it. Those who left for good are `gone`: the game is no longer
   * theirs to see, but the room has to be found if the account is deleted.
   */
  accounts: { id: string; gone: boolean }[]
  config: RoomConfig2048
  players: number
  decided: boolean
  /** When the room goes, or 0 while someone is in it. */
  until: number
}

export function openGame2048(state: RoomState2048): OpenGame2048 | null {
  const { config, phase } = state
  if (!isPatient(config) || phase.name === 'closed' || state.boards.length === 0) return null
  const all = state.players.filter((p) => hasPlayed(state, p.seat))
  const accounts = all.flatMap(({ account, goneAt }) =>
    account ? [{ id: account.id, gone: goneAt === 0 }] : [],
  )
  if (accounts.length === 0) return null
  return {
    accounts,
    config,
    players: all.filter(({ goneAt }) => goneAt !== 0).length,
    decided: phase.name === 'results',
    until: closesAt(state) ?? 0,
  }
}

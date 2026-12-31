import { checkGuess, type GuessProblem, statusOf } from './game.ts'
import type { RoomWord } from './pick-words.ts'

export type { RoomWord } from './pick-words.ts'

export const ROOM_WORDS = ['past', 'easy', 'normal', 'spicy'] as const
export const ROOM_ROUNDS = [3, 5, 7, 10] as const
export const ROOM_SECONDS = [60, 120, 180, 300] as const
export const MAX_PLAYERS = 8
export const MIN_PLAYERS = 2

const SECOND = 1000
const MINUTE = 60 * SECOND
const COUNTDOWN = 3 * SECOND
const REVEAL = 10 * SECOND
const AWAY_AFTER = MINUTE
const NEW_HOST_AFTER = 30 * SECOND
const LOBBY_SEAT_KEPT = 3 * MINUTE
/** For a reload or a tunnel. In the lobby it is as long as a seat is kept. */
const CLOSE_AFTER = MINUTE
/** Two for each removed player: their browser and their account. */
const MAX_REMOVED = 64

export interface RoomConfig {
  words: (typeof ROOM_WORDS)[number]
  rounds: (typeof ROOM_ROUNDS)[number]
  seconds: (typeof ROOM_SECONDS)[number]
  hard: boolean
}

export type RoomPhase =
  | { name: 'lobby' }
  | { name: 'countdown'; until: number }
  | { name: 'playing'; round: number; until: number }
  | { name: 'reveal'; round: number; until: number }
  | { name: 'results'; cutShort: boolean }
  | { name: 'closed' }

/** Someone's account, as the server knows it from their session. Never from the browser. */
export interface PlayerAccount {
  id: string
  username: string
}

export interface Player {
  seat: number
  token: string
  name: string
  /** Null for a guest. */
  account: PlayerAccount | null
  /** The first round this player takes part in. */
  from: number
  connectedAt: number
  /** When the connection dropped, or null while connected. 0 means they left on purpose. */
  goneAt: number | null
}

export interface Board {
  guesses: string[]
  /** Time left when the board was finished, or null while it is not. */
  left: number | null
}

export interface RoomState {
  config: RoomConfig
  phase: RoomPhase
  players: Player[]
  nextSeat: number
  /** Seat of the player in charge now, or null in an empty room. */
  host: number | null
  /** Seat of the first host, who gets the role back on return. */
  owner: number | null
  /** Nobody new gets in. */
  locked: boolean
  /** Tokens and account ids of players the host has removed. */
  removed: string[]
  words: RoomWord[]
  used: string[]
  /** One record per round, keyed by seat. */
  boards: Record<number, Board>[]
  /** When the last person disconnected, or null while anyone is here. */
  emptyAt: number | null
}

export type RoomEvent =
  | { type: 'join'; token: string; name: string; account?: PlayerAccount | null }
  | { type: 'drop'; seat: number }
  | { type: 'leave'; seat: number }
  | { type: 'start'; seat: number; words: RoomWord[] }
  | { type: 'guess'; seat: number; round: number; index: number; word: string }
  | { type: 'next'; seat: number }
  | { type: 'remove'; seat: number; who: number }
  | { type: 'lock'; seat: number; locked: boolean }
  | { type: 'tick' }

export type RoomProblem =
  | GuessProblem
  | { kind: 'full' }
  | { kind: 'locked' }
  | { kind: 'removed' }
  | { kind: 'late' }
  | { kind: 'not-now' }
  | { kind: 'no-words' }

export interface StepResult {
  state: RoomState
  problem: RoomProblem | null
}

type Words = { has(word: string): boolean }

export function createRoom(config: RoomConfig, now: number): RoomState {
  return {
    config,
    phase: { name: 'lobby' },
    players: [],
    nextSeat: 0,
    host: null,
    owner: null,
    locked: false,
    removed: [],
    words: [],
    used: [],
    boards: [],
    emptyAt: now,
  }
}

/**
 * The whole room: old state and one event in, new state out. The given state is not changed.
 * Everything already due is settled first, so an event that arrives after a deadline is late
 * even if the alarm has not fired yet.
 */
export function step(before: RoomState, event: RoomEvent, now: number, words: Words): StepResult {
  const state = structuredClone(before)
  settle(state, now)
  const problem = state.phase.name === 'closed' ? NOT_NOW : apply(state, event, now, words)
  settle(state, now)
  return { state, problem }
}

const NOT_NOW: RoomProblem = { kind: 'not-now' }
const LATE: RoomProblem = { kind: 'late' }

interface Who {
  token: string
  account?: Pick<PlayerAccount, 'id'> | null
}

/** The account comes first, so that a player can go on with another device. */
function findPlayer({ players }: RoomState, { token, account }: Who): Player | undefined {
  const same = account && players.find((player) => player.account?.id === account.id)
  if (same) return same
  // Two people can share a browser. The seat of one account is not for another.
  return players.find((p) => p.token === token && (!account || !p.account))
}

export function seatFor(state: RoomState, who: Who): number | null {
  return findPlayer(state, who)?.seat ?? null
}

function apply(state: RoomState, event: RoomEvent, now: number, words: Words): RoomProblem | null {
  switch (event.type) {
    case 'join':
      return join(state, event, now)
    case 'drop':
      return drop(state, event.seat, now, now)
    case 'leave':
      return leave(state, event.seat, now)
    case 'start':
      return start(state, event, now)
    case 'guess':
      return guess(state, event, now, words)
    case 'next':
      if (state.phase.name !== 'reveal' || event.seat !== state.host) return NOT_NOW
      state.phase.until = now
      return null
    case 'remove':
      return remove(state, event)
    case 'lock':
      if (event.seat !== state.host) return NOT_NOW
      state.locked = event.locked
      return null
    case 'tick':
      return null
    default:
      return event satisfies never
  }
}

function join(
  state: RoomState,
  { token, name, account = null }: Extract<RoomEvent, { type: 'join' }>,
  now: number,
): RoomProblem | null {
  if ([token, account?.id].some((id) => id !== undefined && state.removed.includes(id))) {
    return { kind: 'removed' }
  }
  const known = findPlayer(state, { token, account })
  if (!known && state.locked) return { kind: 'locked' }
  // During a game an away player keeps the seat. Before and after one it is free for others.
  const inGame = state.phase.name !== 'lobby' && state.phase.name !== 'results'
  const taken = state.players.filter((p) => p !== known && (inGame || !isAway(p, now)))
  if (taken.length >= MAX_PLAYERS) return { kind: 'full' }
  if (known) {
    if (known.goneAt !== null) known.connectedAt = now
    known.goneAt = null
    known.token = token
    known.account ??= account
    if (known.seat === state.owner) state.host = known.seat
  } else {
    const seat = state.nextSeat++
    state.players.push({
      seat,
      token,
      name: freeName(state, name),
      account,
      from: firstRound(state),
      connectedAt: now,
      goneAt: null,
    })
    state.owner ??= seat
    state.host ??= seat
  }
  // A game that stood still at the reveal gives the first person back a moment to look.
  if (state.emptyAt !== null && state.phase.name === 'reveal') state.phase.until = now + REVEAL
  state.emptyAt = null
  return null
}

function firstRound({ phase }: RoomState): number {
  return phase.name === 'playing' || phase.name === 'reveal' ? phase.round + 1 : 0
}

function freeName({ players }: RoomState, name: string): string {
  const taken = new Set(players.map((player) => player.name.toLowerCase()))
  let free = name
  for (let i = 2; taken.has(free.toLowerCase()); i++) free = `${name} ${i}`
  return free
}

function drop(state: RoomState, seat: number, now: number, goneAt: number): null {
  const player = state.players.find((p) => p.seat === seat)
  if (player && player.goneAt === null) {
    player.goneAt = goneAt
    if (connected(state).length === 0) state.emptyAt = now
  }
  return null
}

function leave(state: RoomState, seat: number, now: number): null {
  drop(state, seat, now, 0)
  const player = state.players.find((p) => p.seat === seat)
  if (player) player.goneAt = 0
  return null
}

function remove(
  state: RoomState,
  { seat, who }: { seat: number; who: number },
): RoomProblem | null {
  const player = state.players.find((p) => p.seat === who)
  if (seat !== state.host || who === seat || !player) return NOT_NOW
  state.players = state.players.filter((p) => p !== player)
  const { token, account } = player
  state.removed = [...state.removed, token, ...(account ? [account.id] : [])].slice(-MAX_REMOVED)
  if (state.owner === who) state.owner = seat
  return null
}

function start(
  state: RoomState,
  { seat, words }: { seat: number; words: RoomWord[] },
  now: number,
): RoomProblem | null {
  const ready = state.phase.name === 'lobby' || state.phase.name === 'results'
  if (!ready || seat !== state.host || connected(state).length < MIN_PLAYERS) return NOT_NOW
  // Someone whose connection dropped a moment ago is still part of the game.
  state.players = state.players.filter((player) => !isAway(player, now))
  if (!state.players.some((player) => player.seat === state.owner)) state.owner = state.host
  for (const player of state.players) player.from = 0
  state.words = words
  state.used.push(...words.map((word) => word.answer))
  state.boards = []
  state.phase = { name: 'countdown', until: now + COUNTDOWN }
  return null
}

function guess(
  state: RoomState,
  { seat, round, index, word }: { seat: number; round: number; index: number; word: string },
  now: number,
  words: Words,
): RoomProblem | null {
  const { phase } = state
  if (phase.name !== 'playing' || phase.round !== round) return LATE
  const board = state.boards[round]?.[seat]
  const answer = state.words[round]?.answer
  if (!board || !answer) return LATE
  if (index !== board.guesses.length) return board.guesses[index] === word ? null : LATE

  const problem = checkGuess(
    word,
    { answer, guesses: board.guesses, hard: state.config.hard },
    words,
  )
  if (problem) return problem
  board.guesses.push(word)
  if (statusOf(board.guesses, answer) !== 'playing') board.left = phase.until - now
  return null
}

/** Applies everything the clock has made due. Each pass changes one thing until nothing is due. */
function settle(state: RoomState, now: number): void {
  while (settleOne(state, now));
}

function settleOne(state: RoomState, now: number): boolean {
  const { phase } = state
  if (phase.name === 'closed') return false
  const closing = closesAt(state)
  if (closing !== null && now >= closing) {
    state.phase = { name: 'closed' }
    return true
  }
  if (phase.name === 'lobby') {
    const kept = state.players.filter((p) => p.goneAt === null || now < p.goneAt + LOBBY_SEAT_KEPT)
    if (kept.length < state.players.length) {
      state.players = kept
      if (!kept.some((p) => p.seat === state.owner)) state.owner = null
    }
  }
  if (replaceHost(state, now)) return true

  switch (phase.name) {
    case 'lobby':
    case 'results':
      return false
    case 'countdown':
      if (now < phase.until) return false
      startRound(state, 0, now)
      return true
    case 'playing':
      if (now < phase.until && !everyoneDone(state, phase.round, now)) return false
      state.phase = { name: 'reveal', round: phase.round, until: now + REVEAL }
      return true
    case 'reveal':
      if (now < phase.until || state.emptyAt !== null) return false
      afterReveal(state, phase.round, now)
      return true
    default:
      return phase satisfies never
  }
}

function startRound(state: RoomState, round: number, now: number): void {
  const playing = state.players.filter((player) => player.from <= round)
  state.boards[round] = Object.fromEntries(
    playing.map((p) => [p.seat, { guesses: [], left: null }]),
  )
  state.phase = { name: 'playing', round, until: now + state.config.seconds * SECOND }
}

function afterReveal(state: RoomState, round: number, now: number): void {
  const last = round + 1 >= state.words.length
  const alone = state.players.filter((player) => !isAway(player, now)).length < MIN_PLAYERS
  if (last || alone) state.phase = { name: 'results', cutShort: !last }
  else startRound(state, round + 1, now)
}

/** Someone has to be connected, or an empty room would race through its rounds. */
function everyoneDone(state: RoomState, round: number, now: number): boolean {
  const boards = state.boards[round] ?? {}
  const present = state.players.filter((p) => boards[p.seat] && !isAway(p, now))
  return state.emptyAt === null && present.every((player) => boards[player.seat]?.left !== null)
}

/** Returns true when the role moved. The first host keeps the claim to it and gets it on return. */
function replaceHost(state: RoomState, now: number): boolean {
  const host = state.players.find((player) => player.seat === state.host)
  if (host && (host.goneAt === null || now < host.goneAt + hostKept(state))) return false
  const longest = connected(state).sort((a, b) => a.connectedAt - b.connectedAt)[0]
  const next = longest?.seat ?? host?.seat ?? null
  if (next === state.host) return false
  state.host = next
  state.owner ??= next
  return true
}

function hostKept({ phase }: RoomState): number {
  return phase.name === 'lobby' ? LOBBY_SEAT_KEPT : NEW_HOST_AFTER
}

/** When an empty room goes for good, or null while anyone is here. */
function closesAt({ emptyAt, players, phase }: RoomState): number | null {
  if (emptyAt === null) return null
  // Nobody is coming back when all of them said goodbye.
  if (players.length > 0 && players.every((player) => player.goneAt === 0)) return emptyAt
  return emptyAt + (phase.name === 'lobby' ? LOBBY_SEAT_KEPT : CLOSE_AFTER)
}

/** The last word is played. What follows is only its reveal and the results. */
export function isOver({ phase, words }: RoomState): boolean {
  return phase.name === 'reveal' && phase.round + 1 >= words.length
}

export function isAway(player: Player, now: number): boolean {
  return player.goneAt !== null && now >= player.goneAt + AWAY_AFTER
}

function connected(state: RoomState): Player[] {
  return state.players.filter((player) => player.goneAt === null)
}

/** The next moment at which the clock alone changes something, or null if it never does. */
export function nextAlarm(state: RoomState, now: number): number | null {
  const { phase } = state
  if (phase.name === 'closed') return null
  const times: number[] = []
  const closing = closesAt(state)
  if (closing !== null) times.push(closing)
  if ('until' in phase) times.push(phase.until)
  for (const { seat, goneAt } of state.players) {
    if (goneAt === null) continue
    times.push(goneAt + (phase.name === 'lobby' ? LOBBY_SEAT_KEPT : AWAY_AFTER))
    if (seat === state.host) times.push(goneAt + hostKept(state))
  }
  const future = times.filter((time) => time > now)
  return future.length > 0 ? Math.min(...future) : null
}

export interface Presence {
  /** Ids of the accounts in the room. */
  accounts: string[]
  /** Everyone in it, guests too. */
  players: number
  locked: boolean
  playing: boolean
}

/**
 * What the friends of the people in a room may hear about it. Someone who dropped stays in it for
 * as long as the seat is waited for, since a phone often drops while its owner sends the link.
 */
export function presence(state: RoomState, now: number): Presence {
  const { phase, locked } = state
  const kept = phase.name === 'lobby' ? LOBBY_SEAT_KEPT : AWAY_AFTER
  const there = state.players.filter((p) => p.goneAt === null || now < p.goneAt + kept)
  const gone = phase.name === 'closed'
  return {
    accounts: gone ? [] : there.flatMap(({ account }) => (account ? [account.id] : [])),
    players: gone ? 0 : there.length,
    locked,
    playing: phase.name === 'countdown' || phase.name === 'playing' || phase.name === 'reveal',
  }
}

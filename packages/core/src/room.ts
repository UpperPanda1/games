import { checkGuess, type GuessProblem, statusOf } from './game.ts'
import type { RoomWord } from './pick-words.ts'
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
} from './room-people.ts'

export type { RoomWord } from './pick-words.ts'

export const ROOM_WORDS = ['past', 'easy', 'normal', 'spicy'] as const
export const ROOM_ROUNDS = [3, 5, 7, 10] as const
export const ROOM_SECONDS = [60, 120, 180, 300] as const

const SECOND = 1000
const MINUTE = 60 * SECOND
const COUNTDOWN = 3 * SECOND
const REVEAL = 10 * SECOND
/** For a reload or a tunnel. In the lobby it is as long as a seat is kept. */
const CLOSE_AFTER = MINUTE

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

export interface Player extends RoomPlayer {
  /** The first round this player takes part in. */
  from: number
}

export interface Board {
  guesses: string[]
  /** Time left when the board was finished, or null while it is not. */
  left: number | null
}

export interface RoomState extends RoomPeople<Player> {
  config: RoomConfig
  phase: RoomPhase
  words: RoomWord[]
  used: string[]
  /** One record per round, keyed by seat. */
  boards: Record<number, Board>[]
}

export type RoomEvent =
  | PeopleEvent
  | { type: 'start'; seat: number; words: RoomWord[] }
  | { type: 'guess'; seat: number; round: number; index: number; word: string }
  | { type: 'next'; seat: number }
  | { type: 'remove'; seat: number; who: number }

export type RoomProblem = GuessProblem | PeopleProblem | { kind: 'no-words' }

export interface StepResult {
  state: RoomState
  problem: RoomProblem | null
}

type Words = { has(word: string): boolean }

export function createRoom(config: RoomConfig, now: number): RoomState {
  return {
    ...noPeople(now),
    config,
    phase: { name: 'lobby' },
    words: [],
    used: [],
    boards: [],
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

function apply(state: RoomState, event: RoomEvent, now: number, words: Words): RoomProblem | null {
  switch (event.type) {
    case 'join':
      return join(state, event, now)
    case 'drop':
      return drop(state, event.seat, now)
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
      return lock(state, event)
    case 'tick':
      return null
    default:
      return event satisfies never
  }
}

function join(
  state: RoomState,
  event: Extract<RoomEvent, { type: 'join' }>,
  now: number,
): RoomProblem | null {
  const wasEmpty = state.emptyAt !== null
  // During a game an away player keeps the seat. Before and after one it is free for others.
  const inGame = state.phase.name !== 'lobby' && state.phase.name !== 'results'
  const problem = admit(state, event, now, {
    fits: (others) => others.filter((p) => inGame || !isAway(p, now)).length < MAX_PLAYERS,
    make: (player) => ({ ...player, from: firstRound(state) }),
  })
  if (problem) return problem
  // A game that stood still at the reveal gives the first person back a moment to look.
  if (wasEmpty && state.phase.name === 'reveal') state.phase.until = now + REVEAL
  return null
}

function firstRound({ phase }: RoomState): number {
  return phase.name === 'playing' || phase.name === 'reveal' ? phase.round + 1 : 0
}

function start(
  state: RoomState,
  { seat, words }: { seat: number; words: RoomWord[] },
  now: number,
): RoomProblem | null {
  const ready = state.phase.name === 'lobby' || state.phase.name === 'results'
  if (!ready || seat !== state.host || connected(state).length < MIN_PLAYERS) return NOT_NOW
  // Someone whose connection dropped a moment ago is still part of the game.
  clearAway(state, now)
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
  if (phase.name === 'lobby') clearSeats(state, now)
  if (replaceHost(state, now, phase.name === 'lobby')) return true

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

/** When an empty room goes for good, or null while anyone is here. */
function closesAt(state: RoomState): number | null {
  return emptyUntil(state, state.phase.name === 'lobby' ? LOBBY_SEAT_KEPT : CLOSE_AFTER)
}

/** The last word is played. What follows is only its reveal and the results. */
export function isOver({ phase, words }: RoomState): boolean {
  return phase.name === 'reveal' && phase.round + 1 >= words.length
}

/** The next moment at which the clock alone changes something, or null if it never does. */
export function nextAlarm(state: RoomState, now: number): number | null {
  const { phase } = state
  if (phase.name === 'closed') return null
  const times = absences(state, phase.name === 'lobby')
  const closing = closesAt(state)
  if (closing !== null) times.push(closing)
  if ('until' in phase) times.push(phase.until)
  return nextOf(times, now)
}

export function presence(state: RoomState, now: number): Presence {
  const { name } = state.phase
  const still = name === 'closed' || name === 'lobby' || name === 'results'
  return presenceOf(state, still ? name : 'playing', now)
}

import { statusOf } from './game.ts'
import { type Mark, mark } from './mark.ts'
import {
  type Board,
  isAway,
  type RoomConfig,
  type RoomPhase,
  type RoomProblem,
  type RoomState,
  type RoomWord,
} from './room.ts'
import { LOSS_AS_GUESSES, roomPoints } from './score.ts'

/** Raise this when an old tab could no longer understand the messages. */
export const ROOM_PROTOCOL = 1

export type ClientMessage =
  | { type: 'hello'; v: number; token: string; name: string }
  | { type: 'start' }
  | { type: 'guess'; round: number; index: number; word: string }
  | { type: 'next' }
  | { type: 'leave' }

export type RoomEnd = 'gone' | 'full' | 'elsewhere' | 'old' | 'left'

export type ServerMessage =
  | ({ type: 'view' } & RoomView)
  | { type: 'refused'; problem: RoomProblem }
  | { type: 'end'; reason: RoomEnd }

export interface BoardView {
  seat: number
  count: number
  done: boolean
  marks: Mark[][] | null
  guesses: string[] | null
  points: number | null
}

export interface TableRow {
  seat: number
  place: number
  points: number
  solved: number
  guesses: number
  ms: number
}

export interface RoundView {
  answer: string
  no: number | null
  /** Guesses used by seat: 1 to 6, 0 for a miss. A seat that did not play is left out. */
  solvedIn: Record<number, number>
}

export interface RoomView {
  /** The server's clock, so that a browser with a wrong clock still counts down correctly. */
  now: number
  you: number
  host: number | null
  config: RoomConfig
  phase: RoomPhase
  players: { seat: number; name: string; here: boolean; away: boolean }[]
  /** Your board in this round, or null while you only watch. */
  board: BoardView | null
  others: BoardView[]
  /** Only sent once the round is over. */
  answer: RoomWord | null
  /** Standings over the finished rounds. */
  table: TableRow[]
  /** Every round, sent with the results. */
  rounds: RoundView[]
}

/**
 * What one player may know right now. This is the only place that decides it:
 * everything sent to a browser about a room passes through here.
 */
export function viewFor(state: RoomState, you: number, now: number): RoomView {
  const { phase, config, host } = state
  const round = phase.name === 'playing' || phase.name === 'reveal' ? phase.round : null
  const boards = round === null ? {} : (state.boards[round] ?? {})
  const word = round === null ? undefined : state.words[round]
  const over = phase.name === 'reveal'
  const mine = boards[you]
  // Someone still guessing sees only counts, because colors alone help narrow the word down.
  const seesColors = over || (mine !== undefined && mine.left !== null)

  const show = (seat: number, board: Board): BoardView => {
    const own = seat === you
    const answer = word?.answer ?? ''
    return {
      seat,
      count: board.guesses.length,
      done: board.left !== null,
      marks: own || seesColors ? board.guesses.map((guess) => mark(guess, answer)) : null,
      guesses: own || over ? board.guesses : null,
      points: over ? pointsOf(board, answer, config) : null,
    }
  }

  return {
    now,
    you,
    host,
    config,
    phase,
    players: state.players.map((player) => ({
      seat: player.seat,
      name: player.name,
      here: player.goneAt === null,
      away: isAway(player, now),
    })),
    board: mine ? show(you, mine) : null,
    others: state.players.flatMap(({ seat }) => {
      const board = boards[seat]
      return board && seat !== you ? [show(seat, board)] : []
    }),
    answer: over ? (word ?? null) : null,
    table: standings(state),
    rounds: phase.name === 'results' ? state.boards.map((_, i) => roundView(state, i)) : [],
  }
}

function solved(board: Board, answer: string): boolean {
  return statusOf(board.guesses, answer) === 'won'
}

function pointsOf(board: Board, answer: string, config: RoomConfig): number {
  if (!solved(board, answer)) return 0
  return roomPoints(board.guesses.length, board.left ?? 0, config.seconds * 1000)
}

function roundView(state: RoomState, round: number): RoundView {
  const { answer, no } = state.words[round] ?? { answer: '', no: null }
  const boards = Object.entries(state.boards[round] ?? {})
  return {
    answer,
    no,
    solvedIn: Object.fromEntries(
      boards.map(([seat, board]) => [seat, solved(board, answer) ? board.guesses.length : 0]),
    ),
  }
}

/** A missed round counts as seven guesses and the full time, so giving up early never helps. */
function standings(state: RoomState): TableRow[] {
  const { phase, config } = state
  const finished = phase.name === 'playing' ? phase.round : state.boards.length
  const limit = config.seconds * 1000
  // Someone who joins once the game is over has no place in it.
  const inGame = state.players.filter(
    ({ seat }) => phase.name !== 'results' || state.boards.some((boards) => boards[seat]),
  )
  const rows = inGame.map(({ seat }) => {
    const row = { seat, place: 0, points: 0, solved: 0, guesses: 0, ms: 0 }
    for (let round = 0; round < finished; round++) {
      const board = state.boards[round]?.[seat]
      const answer = state.words[round]?.answer ?? ''
      const won = board !== undefined && solved(board, answer)
      row.points += board ? pointsOf(board, answer, config) : 0
      row.solved += won ? 1 : 0
      row.guesses += won ? board.guesses.length : LOSS_AS_GUESSES
      row.ms += won ? limit - (board.left ?? 0) : limit
    }
    return row
  })
  rows.sort(byRank)
  rows.forEach((row, i) => {
    const above = rows[i - 1]
    row.place = above && byRank(above, row) === 0 ? above.place : i + 1
  })
  return rows
}

function byRank(a: TableRow, b: TableRow): number {
  return b.points - a.points || b.solved - a.solved || a.guesses - b.guesses || a.ms - b.ms
}

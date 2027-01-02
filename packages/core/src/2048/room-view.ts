import { connected, isAway, MIN_PLAYERS, type PeopleEvent } from '../room-people.ts'
import type { PlayerView, RoomEnd } from '../room-view.ts'
import {
  boardsNow,
  enoughToGoOn,
  isFull,
  mayEndFrom,
  type RoomBoard2048,
  type RoomConfig2048,
  type RoomPhase2048,
  type RoomProblem2048,
  type RoomState2048,
} from './room.ts'
import { highestTile } from './rules.ts'

/** Raise this when an old tab could no longer understand the messages. */
export const ROOM_PROTOCOL_2048 = 2048

type WithoutSeat<T> = T extends unknown ? Omit<T, 'seat'> : never

export type ClientMessage2048 =
  | { type: 'hello'; v: number; token: string; name: string }
  | { type: 'start' }
  | { type: 'moves'; round: number; from: number; score: number; moves: string }
  | { type: 'watch'; on: boolean }
  | { type: 'next' }
  | { type: 'end' }
  | { type: 'remove'; who: number }
  | WithoutSeat<Extract<PeopleEvent, { type: 'lock' | 'leave' }>>

export type ServerMessage2048 =
  | ({ type: 'view' } & RoomView2048)
  | { type: 'refused'; problem: RoomProblem2048 }
  | { type: 'end'; reason: RoomEnd }

export interface BoardView2048 {
  seat: number
  cells: readonly number[]
  score: number
  n: number
  top: number
  state: RoomBoard2048['state']
  /** Whether this board has won its round. Only once that is over. */
  won: boolean
  /** The number behind the tiles, for your own board and for those you watch. */
  id: string | null
  /** The moves that led here last, to play them back. */
  last: string | null
}

export interface PlayerView2048 extends PlayerView {
  watching: boolean
  /** Said goodbye, and is not expected back. */
  left: boolean
}

export interface TableRow2048 {
  seat: number
  place: number
  /** Rounds won. */
  wins: number
  /** The scores of all rounds together. */
  total: number
}

export interface RoundView2048 {
  /** Score by seat. A seat that did not play is left out. */
  scores: Record<number, number>
  winners: number[]
}

export interface RoomView2048 {
  /** The server's clock, so that a browser with a wrong clock still counts down correctly. */
  now: number
  you: number
  host: number | null
  config: RoomConfig2048
  phase: RoomPhase2048
  locked: boolean
  players: PlayerView2048[]
  /** Your board in this round, or null while you watch. */
  board: BoardView2048 | null
  /** The others, by seat while they play, and the winner first after that. */
  others: BoardView2048[]
  table: TableRow2048[]
  /** Every finished round. */
  rounds: RoundView2048[]
  /** From when on you may end this round, or the game between two. Null if you cannot. */
  mayEndFrom: number | null
  /** Whether enough people are there for the next round. */
  enough: boolean
  /** Whether all eight places to play are taken. */
  full: boolean
}

/** What one person may know right now. The only place that decides it, as `viewFor` for words. */
export function viewFor2048(state: RoomState2048, you: number, now: number): RoomView2048 {
  const { phase, config, host, locked } = state
  const live = boardsNow(state)
  const shown = live ?? (phase.name === 'reveal' || phase.name === 'results' ? lastOf(state) : {})
  const mine = shown[you]
  const winners = live ? [] : winnersOf(shown, config)
  // The numbers are for playing on and for the animation. A player needs only their own.
  const watches = live !== null && mine?.state !== 'open'
  const signedIn = state.players.some((player) => player.seat === you && player.account)

  const show = (seat: number, board: RoomBoard2048): BoardView2048 => {
    const { cells, score, n, id, last } = board
    const own = seat === you
    return {
      seat,
      cells,
      score,
      n,
      top: highestTile(cells),
      state: board.state,
      won: winners.includes(seat),
      id: live && (own || watches) ? id : null,
      last: watches && !own ? last : null,
    }
  }

  return {
    now,
    you,
    host,
    config,
    phase,
    locked,
    players: state.players.map((player) => ({
      seat: player.seat,
      name: player.name,
      username: signedIn ? (player.account?.username ?? null) : null,
      here: player.goneAt === null,
      away: isAway(player, now),
      watching: player.watching,
      left: player.goneAt === 0,
    })),
    board: mine ? show(you, mine) : null,
    others: state.players
      .flatMap(({ seat }) => {
        const board = shown[seat]
        return board && seat !== you ? [show(seat, board)] : []
      })
      .toSorted((a, b) =>
        // A list that is watched must not change under the finger.
        live ? a.seat - b.seat : Number(b.won) - Number(a.won) || b.score - a.score,
      ),
    table: standings(state),
    rounds: finished(state).map((boards) => ({
      scores: Object.fromEntries(Object.entries(boards).map(([seat, { score }]) => [seat, score])),
      winners: winnersOf(boards, config),
    })),
    mayEndFrom: you === host ? mayEndFrom(state, now) : null,
    enough:
      phase.name === 'reveal'
        ? enoughToGoOn(state, now)
        : connected(state).filter((player) => !player.watching).length >= MIN_PLAYERS,
    full: isFull(state, now),
  }
}

const lastOf = ({ boards }: RoomState2048) => boards.at(-1) ?? {}

const finished = (state: RoomState2048) =>
  boardsNow(state) ? state.boards.slice(0, -1) : state.boards

/** Nobody wins with nothing, and nobody who gave up. Equal boards win together. */
function winnersOf(boards: Record<number, RoomBoard2048>, config: RoomConfig2048): number[] {
  const rank = ({ state, cells, score }: RoomBoard2048) => {
    if (state === 'made') return [1, 0, 0]
    return [0, config.mode === 'race' ? highestTile(cells) : 0, score]
  }
  const still = Object.entries(boards)
    .filter(([, { state, score }]) => state !== 'quit' && score > 0)
    .map(([seat, board]) => ({ seat: Number(seat), rank: rank(board) }))
    .toSorted((a, b) => compare(b.rank, a.rank))
  return still.filter((other) => compare(other.rank, still[0]?.rank ?? []) === 0).map((b) => b.seat)
}

const compare = (a: readonly number[], b: readonly number[]): number =>
  a.map((value, i) => value - (b[i] ?? 0)).find((difference) => difference !== 0) ?? 0

/** Whether someone was still in the game at its last round. */
const stayed = (state: RoomState2048, seat: number) =>
  (lastOf(state)[seat]?.state ?? 'quit') !== 'quit'

/** Those who stayed to the end, then by rounds won, then by points. */
function standings(state: RoomState2048): TableRow2048[] {
  const rounds = finished(state)
  const all = state.boards
  const won = rounds.flatMap((boards) => winnersOf(boards, state.config))
  const rows = state.players
    .filter(({ seat }) => all.some((boards) => boards[seat]))
    .map(({ seat }) => ({
      seat,
      place: 0,
      wins: won.filter((winner) => winner === seat).length,
      total: rounds.reduce((sum, boards) => sum + (boards[seat]?.score ?? 0), 0),
    }))
    .toSorted(
      (a, b) =>
        Number(stayed(state, b.seat)) - Number(stayed(state, a.seat)) ||
        b.wins - a.wins ||
        b.total - a.total,
    )
  rows.forEach((row, i) => {
    const above = rows[i - 1]
    const same =
      above?.wins === row.wins &&
      above.total === row.total &&
      stayed(state, above.seat) === stayed(state, row.seat)
    row.place = same ? above.place : i + 1
  })
  return rows
}

/**
 * What a game that has just ended adds to the figures of the accounts in it. Everyone who made a
 * move has played, or a loser could leave to keep the win of another from counting.
 */
export function tally2048(
  before: RoomState2048,
  state: RoomState2048,
): { account: string; won: boolean }[] {
  const { phase } = state
  if (before.phase.name === 'results' || phase.name !== 'results' || phase.cutShort) return []
  const table = standings(state)
  const rows = state.players.flatMap(({ seat, account }) => {
    if (!account || !state.boards.some((boards) => (boards[seat]?.n ?? 0) > 0)) return []
    const row = table.find((other) => other.seat === seat)
    return [{ account: account.id, won: row?.place === 1 && row.wins > 0 && stayed(state, seat) }]
  })
  return rows.length < 2 ? [] : rows
}

import {
  type BoardView2048,
  canMove2048,
  type Direction,
  type Grid2048,
  highestTile,
  LOT_2048,
  MOST_MOVES_2048,
  play2048,
  type RoomConfig2048,
  type Turn2048,
  turn2048,
} from '@games/core'
import { type Tile, tilesAfter, tilesOf } from '../tiles.ts'

/**
 * The own board in a room. It runs ahead of the room: `confirmed` is what the room has, and
 * `waiting` are the moves since then. The functions here are pure, and `use-room-board.ts` sends.
 */
export interface OwnBoard {
  id: string
  confirmed: Grid2048
  waiting: string
  /** How many of the waiting moves are on their way. */
  sent: number
  /** What the player sees: the confirmed board and all waiting moves. */
  grid: Grid2048
  tiles: readonly Tile[]
  /** The last move, for reading it out. Null after the board came from the room. */
  turn: (Turn2048 & { direction: Direction }) | null
  /** The view this was last compared with. */
  seen: BoardView2048
}

const gridOf = ({ cells, score, n }: Grid2048): Grid2048 => ({ cells, score, n })

const same = (a: Grid2048, b: Grid2048) =>
  a.n === b.n && a.score === b.score && a.cells.every((level, cell) => level === b.cells[cell])

/** The board as the room has it, with moves that it has not got yet. */
export function adopt(seen: BoardView2048, waiting = ''): OwnBoard {
  const id = seen.id ?? ''
  const confirmed = gridOf(seen)
  const grid = play2048(id, confirmed, waiting)
  return { id, confirmed, waiting, sent: 0, grid, tiles: tilesOf(grid), turn: null, seen }
}

/**
 * Compares with a new view. Waiting moves that the room has by now are checked against its board.
 * If that one came about differently, another device has played, and the room's board counts.
 */
export function settleOwn(own: OwnBoard, seen: BoardView2048): OwnBoard {
  if (seen.id !== own.id) return adopt(seen)
  if (same(seen, own.confirmed)) return { ...own, seen }
  const rest = restAfter(own.id, own.confirmed, own.waiting, seen)
  if (rest === null) return adopt(seen)
  // The tiles stay, or a slide that is under way would jump.
  const sent = Math.max(0, own.sent - (seen.n - own.confirmed.n))
  return { ...own, confirmed: gridOf(seen), waiting: rest, sent, seen }
}

/** The moves that are left once `from` has come to `to`, or null if it never does. */
export function restAfter(
  id: string,
  from: Grid2048,
  waiting: string,
  to: Grid2048,
): string | null {
  const made = to.n - from.n
  if (made < 0 || made > waiting.length) return null
  return same(play2048(id, from, waiting.slice(0, made)), to) ? waiting.slice(made) : null
}

/** Whether the board has come to its end, by the rules of this room. */
export function isDone(grid: Grid2048, config: RoomConfig2048): boolean {
  if (config.mode === 'race' && highestTile(grid.cells) >= config.tile) return true
  const most = config.mode === 'moves' ? config.moves : MOST_MOVES_2048
  return grid.n >= most || !canMove2048(grid.cells)
}

/** One move, or null if it would change nothing. */
export function moveOwn(own: OwnBoard, direction: Direction): OwnBoard | null {
  const turn = turn2048(own.id, own.grid, direction)
  if (!turn) return null
  const tiles = tilesAfter(own.tiles, turn)
  return {
    ...own,
    grid: turn.grid,
    tiles,
    turn: { ...turn, direction },
    waiting: own.waiting + direction,
  }
}

/**
 * The next moves to send, or null if there are none. While some are on their way the rest waits
 * for the answer, unless this is the `last` chance. One connection keeps them in order.
 */
export function nextLot({ id, confirmed, waiting, sent }: OwnBoard, last = false) {
  const moves = waiting.slice(sent, sent + LOT_2048)
  if (moves === '' || (sent > 0 && !last)) return null
  const { n, score } = play2048(id, confirmed, waiting.slice(0, sent))
  return { from: n, score, moves }
}

/** Each board has an entry of its own, since someone can be in several games. */
const KEY = 'room-2048:'
/** A room is gone by then. */
const KEPT = 8 * 86_400_000

/** Keeps the waiting moves for a tab that is closed without a connection. */
export function keepWaiting({ id, confirmed, waiting }: OwnBoard): void {
  try {
    if (waiting === '') localStorage.removeItem(KEY + id)
    else localStorage.setItem(KEY + id, JSON.stringify({ confirmed, waiting, at: Date.now() }))
  } catch {
    // The moves are then only in this tab.
  }
}

/** Removes what belongs to rooms that are long gone. */
function sweep(now: number): void {
  for (const key of Object.keys(localStorage)) {
    if (!key.startsWith(KEY)) continue
    const at = /"at":(\d+)\}$/.exec(localStorage.getItem(key) ?? '')?.[1]
    if (!at || Number(at) < now - KEPT) localStorage.removeItem(key)
  }
}

/** The board of a page that has just opened, with moves that an earlier one could not send. */
export function openOwn(seen: BoardView2048): OwnBoard {
  try {
    sweep(Date.now())
    const kept: unknown = JSON.parse(localStorage.getItem(KEY + seen.id) ?? 'null')
    const { confirmed, waiting } = Object(kept)
    if (seen.id && seen.state === 'open' && /^[urdl]+$/.test(waiting)) {
      const rest = restAfter(seen.id, confirmed, waiting, seen)
      if (rest !== null) return adopt(seen, rest)
    }
  } catch {
    // Not ours, or damaged. The room knows better.
  }
  return adopt(seen)
}

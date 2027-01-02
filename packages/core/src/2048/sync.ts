import { highestTile, isOver2048, MOST_MOVES_2048, replay2048 } from './rules.ts'

/** One game, as the browser sends it. The server believes nothing but the moves. */
export interface Sent2048 {
  id: string
  moves: string
  /** The player began a new game instead of going on. */
  left: boolean
  /** Played without an account and added later. It has no place in "this week". */
  imported: boolean
  /** When the last move was made, or the game was put away. */
  at: number
}

/** One game, as the server has judged it. */
export interface Kept2048 {
  id: string
  /** `over`: no move was possible any more. `left`: put away by the player. */
  state: 'open' | 'left' | 'over'
  imported: boolean
  /** How many moves. */
  n: number
  score: number
  /** The level of the highest tile. */
  top: number
  at: number
  /** Empty once the game has ended. Then only the result is kept. */
  moves: string
}

const STATES = ['open', 'left', 'over'] as const

/** What one request holds at most, unless it is a single game that is longer. */
export const SYNC_MOVES_2048 = 3000
export const SYNC_GAMES_2048 = 100

/** Below a tile of 128, a game that was put away was a false start. */
export const WORTH_COUNTING = 7

/** Whether a game belongs in the figures. The board in the API holds the same rule in SQL. */
export function counts2048({ state, top }: Pick<Kept2048, 'state' | 'top'>): boolean {
  return state === 'over' || (state === 'left' && top >= WORTH_COUNTING)
}

/** The game as its moves tell it, or null if it has none. */
export function settle2048({ id, moves, left, imported, at }: Sent2048, now: number) {
  const position = replay2048(id, moves)
  const n = position.moves.length
  if (n === 0) return null
  const state = isOver2048(position) ? 'over' : left ? 'left' : 'open'
  const kept: Kept2048 = {
    id,
    state,
    imported,
    n,
    score: position.score,
    top: highestTile(position.cells),
    at: Math.min(at, now),
    moves: state === 'open' ? position.moves : '',
  }
  return kept
}

type Copy = Pick<Kept2048, 'state' | 'n'>

/**
 * Whether a copy takes the place of the stored one. What is over stays, or an older copy on
 * another device would be a second try. `SAVE_2048` in the API holds the same rule in SQL.
 */
export function replaces2048(incoming: Copy, stored: Copy): boolean {
  if (stored.state === 'over') return false
  if (incoming.n !== stored.n) return incoming.n > stored.n
  return STATES.indexOf(incoming.state) > STATES.indexOf(stored.state)
}

const LEFT = 1
const IMPORTED = 2

/** One line for each game: id, flags, time, moves. */
export function encodeSent2048(games: readonly Sent2048[]): string {
  return games
    .map(({ id, moves, left, imported, at }) =>
      [id, (left ? LEFT : 0) + (imported ? IMPORTED : 0), at, moves].join(' '),
    )
    .join('\n')
}

const SENT = /^([0-9a-f]{16}) ([0-3]) (\d{1,15}) ([urdl]*)$/

/** Null if any line is not exactly what `encodeSent2048` writes. */
export function decodeSent2048(text: string): Sent2048[] | null {
  return decode(text, (line) => {
    const [, id, flags, at, moves] = SENT.exec(line) ?? []
    if (id === undefined || moves === undefined || moves.length > MOST_MOVES_2048) return null
    return {
      id,
      moves,
      left: (Number(flags) & LEFT) !== 0,
      imported: (Number(flags) & IMPORTED) !== 0,
      at: Number(at),
    }
  })
}

/** One line for each game: id, state, imported, moves made, score, tile, time, moves. */
export function encodeKept2048(games: readonly Kept2048[]): string {
  return games
    .map(({ id, state, imported, n, score, top, at, moves }) =>
      [id, STATES.indexOf(state), imported ? 1 : 0, n, score, top, at, moves].join(' '),
    )
    .join('\n')
}

const KEPT = /^([0-9a-f]{16}) ([0-2]) ([01]) (\d{1,5}) (\d{1,8}) (\d{1,2}) (\d{1,15}) ([urdl]*)$/

/** Null if any line is not exactly what the server writes. */
export function decodeKept2048(text: string): Kept2048[] | null {
  return decode(text, (line) => {
    const [, id, code, imported, n, score, top, at, moves] = KEPT.exec(line) ?? []
    const state = STATES[Number(code)]
    if (id === undefined || state === undefined || moves === undefined) return null
    if (moves.length !== (state === 'open' ? Number(n) : 0)) return null
    return {
      id,
      state,
      imported: imported === '1',
      n: Number(n),
      score: Number(score),
      top: Number(top),
      at: Number(at),
      moves,
    }
  })
}

function decode<T>(text: string, read: (line: string) => T | null): T[] | null {
  if (text === '') return []
  const games: T[] = []
  for (const line of text.split('\n')) {
    const game = read(line)
    if (game === null) return null
    games.push(game)
  }
  return games
}

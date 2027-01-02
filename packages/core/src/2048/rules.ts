/**
 * The rules of 2048. A cell holds a level: 0 for empty, 1 for a tile of 2, 2 for 4, 11 for 2048.
 * Every new tile follows from the number of the game, so whoever has the number and the moves
 * comes to the same board. The server judges games that way.
 */
export const DIRECTIONS = ['u', 'r', 'd', 'l'] as const
export type Direction = (typeof DIRECTIONS)[number]

const SIDE = 4
const CELLS = SIDE * SIDE
/** The level of the tile that gives the game its name. */
export const GOAL_2048 = 11
/** A game is over after this many, so that checking one stays below the server's time limit. */
export const MOST_MOVES_2048 = 20_000

export interface Position2048 {
  cells: readonly number[]
  score: number
  /** One letter for each move so far. */
  moves: string
}

/** What one move does to a board. */
export interface Turn2048 {
  grid: Grid2048
  gained: number
  /** Where the tile of each cell went. */
  to: readonly number[]
  /** The cell of the new tile. */
  added: number
}

export interface Step2048 extends Turn2048 {
  position: Position2048
}

/** The cells of each row or column, one after the other, from the edge that the tiles move to. */
const LINES: Record<Direction, readonly number[]> = {
  u: lines((line, i) => i * SIDE + line),
  d: lines((line, i) => (SIDE - 1 - i) * SIDE + line),
  l: lines((line, i) => line * SIDE + i),
  r: lines((line, i) => line * SIDE + SIDE - 1 - i),
}

function lines(cell: (line: number, i: number) => number): readonly number[] {
  return Array.from({ length: CELLS }, (_, k) => cell(Math.floor(k / SIDE), k % SIDE))
}

/**
 * Moves and joins the tiles in place. Returns the points, or -1 if nothing could move. One flat
 * loop, because a server that has just started has to check thousands of moves with it.
 */
function slide(cells: number[], direction: Direction, to?: number[]): number {
  const line = LINES[direction]
  let gained = 0
  let moved = false
  /** Where the next tile of this line goes. */
  let free = 0
  /** The level of the last tile, unless it was just made. */
  let open = 0
  for (let i = 0; i < CELLS; i++) {
    if (i % SIDE === 0) {
      free = i
      open = 0
    }
    const from = line[i] ?? 0
    const level = cells[from] ?? 0
    if (level === 0) continue
    const joins = level === open
    const target = line[joins ? free - 1 : free] ?? 0
    if (to) to[from] = target
    if (joins) {
      gained += 2 << level
      open = 0
    } else {
      free++
      open = level
    }
    if (target === from) continue
    cells[from] = 0
    cells[target] = joins ? level + 1 : level
    moved = true
  }
  return moved ? gained : -1
}

type Seed = readonly [number, number]

const seedOf = (id: string): Seed => [
  Number.parseInt(id.slice(0, 8), 16) | 0,
  Number.parseInt(id.slice(8), 16) | 0,
]

/** An even spread of 32-bit numbers, one for each `n`. Changing it would void every saved game. */
function scatter(a: number, b: number, n: number): number {
  let x = a ^ Math.imul(n + 1, 0x9e3779b1)
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) ^ b
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35)
  return (x ^ (x >>> 16)) >>> 0
}

/** The empty cells, kept between calls so that a long game makes no garbage. */
const empty = new Array<number>(CELLS).fill(0)

/** Puts tile `n` of the game on an empty cell, of which there has to be one. Returns the cell. */
function addTile(cells: number[], seed: Seed, n: number): number {
  // Not taken apart in the line above, which costs a cold server a third of its time here.
  const a = seed[0]
  const b = seed[1]
  let count = 0
  for (let cell = 0; cell < CELLS; cell++) if (cells[cell] === 0) empty[count++] = cell
  const cell = empty[scatter(a, b, n) % count] ?? 0
  cells[cell] = scatter(b, a, n) % 10 === 0 ? 2 : 1
  return cell
}

/** Tiles that are there before the first move. */
const FIRST = 2

/** A board without the way it came about. That is all it takes to go on with it. */
export interface Grid2048 {
  cells: readonly number[]
  score: number
  /** How many moves were made. */
  n: number
}

/** One move, or null if it would change nothing. */
export function turn2048(id: string, before: Grid2048, direction: Direction): Turn2048 | null {
  const cells = before.cells.slice()
  const to = new Array<number>(CELLS).fill(0)
  const gained = slide(cells, direction, to)
  if (gained < 0) return null
  const added = addTile(cells, seedOf(id), before.n + FIRST)
  return { grid: { cells, score: before.score + gained, n: before.n + 1 }, gained, to, added }
}

/** The same for a game that remembers its moves. */
export function move2048(id: string, before: Position2048, direction: Direction): Step2048 | null {
  const { cells, score, moves } = before
  const turn = turn2048(id, { cells, score, n: moves.length }, direction)
  if (!turn) return null
  const { grid } = turn
  return { ...turn, position: { cells: grid.cells, score: grid.score, moves: moves + direction } }
}

/** The board of a game before its first move. */
export function start2048(id: string): Grid2048 {
  const seed = seedOf(id)
  const cells = new Array<number>(CELLS).fill(0)
  for (let n = 0; n < FIRST; n++) addTile(cells, seed, n)
  return { cells, score: 0, n: 0 }
}

/**
 * Goes on with a board. Stops before the first move that is not possible, after move `most`, and
 * after the one that makes a tile of level `goal`.
 */
export function play2048(
  id: string,
  before: Grid2048,
  moves: string,
  { most = MOST_MOVES_2048, goal = 0 } = {},
): Grid2048 {
  const seed = seedOf(id)
  const cells = before.cells.slice()
  let score = before.score
  let n = before.n
  for (let i = 0; i < moves.length && n < most; i++) {
    const gained = slide(cells, moves[i] as Direction)
    if (gained < 0) break
    score += gained
    addTile(cells, seed, n + FIRST)
    n++
    if (goal > 0 && gained >= 1 << goal && highestTile(cells) >= goal) break
  }
  return { cells, score, n }
}

/** The board after these moves. Stops before the first that is not possible. */
export function replay2048(id: string, moves: string): Position2048 {
  const { cells, score, n } = play2048(id, start2048(id), moves)
  return { cells, score, moves: moves.slice(0, n) }
}

export function canMove2048(cells: readonly number[]): boolean {
  return cells.some(
    (level, cell) =>
      level === 0 ||
      (cell % SIDE < SIDE - 1 && level === cells[cell + 1]) ||
      level === cells[cell + SIDE],
  )
}

export function isOver2048({ cells, moves }: Position2048): boolean {
  return moves.length >= MOST_MOVES_2048 || !canMove2048(cells)
}

export function highestTile(cells: readonly number[]): number {
  return cells.reduce((best, level) => Math.max(best, level), 0)
}

/** The number on a tile. */
export const tileNumber = (level: number): number => 2 ** level

/** As text, because JSON would round a number of 64 bits. `random(max)` is below `max`. */
export function newGameId(random: (max: number) => number): string {
  return Array.from({ length: 16 }, () => random(16).toString(16)).join('')
}

import type { Direction } from '@games/core'
import { type BoardView2048, type Grid2048, play2048, turn2048 } from '@games/core'
import { useEffect, useEffectEvent, useState } from 'react'
import { type Tile, tilesAfter, tilesOf } from '../tiles.ts'

/** A lot of moves is played back over about the time until the next one comes. */
const SPREAD = 1800
const FASTEST = 60
const SLOWEST = 300
/** More than this is not worth watching. The board jumps ahead to the last ones. */
const MOST_BEHIND = 30

interface Shown {
  seen: BoardView2048
  grid: Grid2048
  tiles: readonly Tile[]
  /** Moves that have arrived and are not shown yet. */
  queue: string
}

const jump = (seen: BoardView2048): Shown => ({
  seen,
  grid: seen,
  tiles: tilesOf(seen),
  queue: '',
})

/** What to show once `seen` has arrived. */
export function follow(shown: Shown, seen: BoardView2048): Shown {
  if (seen.id === null || seen.last === null || seen.id !== shown.seen.id) return jump(seen)
  if (seen.n === shown.seen.n) return { ...shown, seen }
  // Something is missing in between, as after a pause in the connection.
  if (seen.n - seen.last.length !== shown.seen.n) return jump(seen)
  const queue = shown.queue + seen.last
  const skip = Math.max(0, queue.length - MOST_BEHIND)
  if (skip === 0) return { ...shown, seen, queue }
  const grid = play2048(seen.id, shown.grid, queue.slice(0, skip))
  return { seen, grid, tiles: tilesOf(grid), queue: queue.slice(skip) }
}

/** The next waiting move, or the board as it is if that should not be possible. */
export function advance({ seen, grid, tiles, queue }: Shown): Shown {
  const turn = turn2048(seen.id ?? '', grid, queue[0] as Direction)
  if (!turn) return jump(seen)
  return { seen, grid: turn.grid, tiles: tilesAfter(tiles, turn), queue: queue.slice(1) }
}

/** The board of someone else, moving as they moved it a moment ago. */
export function usePlayback(board: BoardView2048) {
  const [shown, setShown] = useState(() => jump(board))
  if (board !== shown.seen) setShown(follow(shown, board))

  const step = useEffectEvent(() => setShown(advance))
  const { queue } = shown
  useEffect(() => {
    if (queue === '') return
    const pause = Math.min(SLOWEST, Math.max(FASTEST, SPREAD / queue.length))
    const timer = setTimeout(step, pause)
    return () => clearTimeout(timer)
  }, [queue])
  return shown
}

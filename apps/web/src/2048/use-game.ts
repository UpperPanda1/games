import {
  type Direction,
  GOAL_2048,
  highestTile,
  isOver2048,
  move2048,
  newGameId,
  type Position2048,
  replay2048,
  type Step2048,
  WORTH_COUNTING,
} from '@games/core'
import { useEffect, useEffectEvent, useState } from 'react'
import {
  drop2048,
  ended2048,
  newer2048,
  onOutside2048,
  open2048,
  type Saved2048,
  save2048,
} from '../lib/games-2048.ts'
import { type Tile, tilesAfter, tilesOf } from './tiles.ts'

interface View {
  id: string
  position: Position2048
  tiles: readonly Tile[]
  /** The last move, for reading it out. Null after the board came from somewhere else. */
  step: Step2048 | null
  over: boolean
  notice: string
  /** Stands in for a saved game that may still arrive. Not after the player asked for a new one. */
  waiting: boolean
}

const below = (max: number) => (crypto.getRandomValues(new Uint32Array(1))[0] ?? 0) % max

function show(id: string, moves: string, notice = ''): View {
  const position = replay2048(id, moves)
  const over = isOver2048(position)
  const tiles = tilesOf({ cells: position.cells, n: position.moves.length })
  return { id, position, tiles, step: null, over, notice, waiting: false }
}

/** Nothing is saved before the first move. */
const fresh = (notice = '') => show(newGameId(below), '', notice)

/** The open game that was played last, if there is one besides `except`. */
export function latestOpen(except?: string): [string, Saved2048] | undefined {
  return [...open2048()]
    .filter(([id]) => id !== except)
    .reduce<[string, Saved2048] | undefined>(
      (best, game) => (!best || game[1].at > best[1].at ? game : best),
      undefined,
    )
}

function begin(): View {
  const [id, game] = latestOpen() ?? []
  return id && game ? show(id, game.moves ?? '') : { ...fresh(), waiting: true }
}

const ELSEWHERE = 'Continued on another device or tab'

/** The game on the screen: played in memory, and saved at every move. */
export function useGame2048() {
  const [view, setView] = useState(begin)
  const [unsaved, setUnsaved] = useState(false)
  const { id, position, over } = view

  /** What the board has to become after something else changed the saved game. */
  const follow = (saved: Saved2048 | undefined): View | null => {
    if (!saved || saved.moves === position.moves) return null
    if (saved.moves !== null) return show(id, saved.moves, ELSEWHERE)
    // The server keeps no moves of a game that has ended.
    return saved.n === position.moves.length ? null : fresh('That game has ended on another device')
  }

  const onOutside = useEffectEvent(() => {
    const arrived = view.waiting ? latestOpen() : undefined
    if (arrived) return setView(begin())
    const next =
      over || position.moves === '' ? null : follow(open2048().get(id) ?? ended2048().get(id))
    if (next) setView(next)
    // Draws the offer to go on with another game again.
    else setView((now) => ({ ...now }))
  })
  useEffect(() => onOutside2048(onOutside), [])

  const store = (after: Position2048, state: Saved2048['state']) => {
    const before = open2048().get(id)
    const kept = save2048(id, {
      state,
      moves: after.moves,
      n: after.moves.length,
      score: after.score,
      top: highestTile(after.cells),
      at: Date.now(),
      imported: before?.imported ?? false,
      ...(before?.known && { known: true }),
    })
    setUnsaved(!kept)
  }

  /** Whether another tab has gone on with this game. Then its copy comes first. */
  const catchUp = (): boolean => {
    const elsewhere = position.moves === '' ? null : follow(newer2048(id) ?? undefined)
    if (elsewhere) setView(elsewhere)
    return elsewhere !== null
  }

  const move = (direction: Direction) => {
    if (over) return
    if (catchUp()) return
    const step = move2048(id, position, direction)
    if (!step) return
    const ended = isOver2048(step.position)
    setView({
      id,
      position: step.position,
      tiles: tilesAfter(view.tiles, step),
      step,
      over: ended,
      notice: '',
      waiting: false,
    })
    store(step.position, ended ? 'over' : 'open')
  }

  const top = highestTile(position.cells)
  return {
    ...view,
    top,
    unsaved,
    move,
    /** Whether a new game puts away one that counts, which is worth a question. */
    matters: !over && top >= WORTH_COUNTING,
    reached: top >= GOAL_2048,
    startNew() {
      if (!over && position.moves !== '') {
        if (catchUp()) return
        // A false start that the server has never heard of leaves no trace.
        if (top >= WORTH_COUNTING || open2048().get(id)?.known) store(position, 'left')
        else drop2048(id)
      }
      setView(fresh())
    },
    /** Another open game, offered when this one has not begun or has ended. */
    other: over || position.moves === '' ? latestOpen(id) : undefined,
    resume(other: string) {
      const saved = open2048().get(other)
      if (saved?.moves) setView(show(other, saved.moves))
    },
  }
}

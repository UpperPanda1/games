import {
  type BoardView2048,
  type ClientMessage2048,
  type Direction,
  LOT_2048,
  type RoomView2048,
} from '@games/core'
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { adopt, isDone, keepWaiting, moveOwn, nextLot, openOwn, settleOwn } from './own-board.ts'

const SECOND = 1000
/** Fewer lots where nobody waits for them, because each is a write on the server. */
const EVERY = { race: 2 * SECOND, time: 2 * SECOND, moves: 5 * SECOND, long: 5 * SECOND }
const EVERY_ALONE = 10 * SECOND

interface Options {
  view: RoomView2048
  board: BoardView2048
  round: number
  /** The end of the round on the server's clock, or null. */
  until: number | null
  /** Whether the round still takes moves from the player. */
  open: boolean
  offset: number
  lost: boolean
  /** Grows with each lot that the room could not use. */
  refusals: number
  send(message: ClientMessage2048): boolean
}

/** Plays the own board at once, and brings its moves to the room in lots. */
export function useRoomBoard(options: Options) {
  const { view, board, round, until, open, offset, lost, refusals, send } = options
  const [own, setOwn] = useState(() => openOwn(board))
  const [refused, setRefused] = useState(refusals)
  const timeUp = useTimeUp(until, offset)
  const sentAt = useRef(0)

  // Both are answers of the room, taken in before anything is drawn.
  if (board !== own.seen) setOwn(settleOwn(own, board))
  else if (refusals !== refused) {
    // The room has another board than this one thinks. What the room has is what counts.
    setRefused(refusals)
    setOwn(adopt(board))
  } else if (lost && own.sent > 0) setOwn({ ...own, sent: 0 })

  const done = board.state !== 'open' || isDone(own.grid, view.config)
  const playing = open && !timeUp && !done

  const flush = useEffectEvent((last = false) => {
    const lot = lost || board.state !== 'open' ? null : nextLot(own, last)
    if (!lot || !send({ type: 'moves', round, ...lot })) return
    sentAt.current = Date.now()
    setOwn((now) => ({ ...now, sent: now.sent + lot.moves.length }))
  })

  const { waiting, sent } = own
  const alone = view.players.filter((player) => player.here).length < 2
  const every = alone ? EVERY_ALONE : EVERY[view.config.mode]
  const urgent = !playing || waiting.length >= LOT_2048
  // `waiting` is here so that a move after a long thought does not sit out the pause again.
  useEffect(() => {
    if (waiting === '' || sent > 0 || lost) return
    const wait = urgent ? 0 : Math.max(0, sentAt.current + every - Date.now())
    const timer = setTimeout(() => flush(), wait)
    return () => clearTimeout(timer)
  }, [waiting, sent, lost, urgent, every])

  // After a pause the room should know at once.
  useEffect(() => {
    if (lost) sentAt.current = 0
  }, [lost])

  useEffect(() => keepWaiting(own), [own])

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') flush(true)
    }
    const onLeave = () => flush(true)
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', onLeave)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', onLeave)
    }
  }, [])

  // On the way to another page of the site. The connection closes in an effect, which is later.
  useLayoutEffect(() => () => flush(true), [])

  return {
    ...own,
    playing,
    timeUp,
    done,
    move(direction: Direction) {
      // The timer that says so can be late in a busy browser.
      if (!playing || (until !== null && Date.now() + offset >= until)) return
      const next = moveOwn(own, direction)
      if (next) setOwn(next)
    },
  }
}

/** Whether a moment on the server's clock has passed. */
function useTimeUp(until: number | null, offset: number): boolean {
  const [passed, setPassed] = useState<number | null>(null)
  useEffect(() => {
    if (until === null) return
    const timer = setTimeout(() => setPassed(until), Math.max(0, until - Date.now() - offset))
    return () => clearTimeout(timer)
  }, [until, offset])
  return until !== null && passed === until
}

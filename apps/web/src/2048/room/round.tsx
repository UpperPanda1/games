import {
  type BoardView2048,
  type ClientMessage2048,
  MAX_PLAYERS,
  type RoomConfig2048,
  type RoomPhase2048,
  type RoomView2048,
  tileNumber,
} from '@games/core'
import { useEffect, useState } from 'react'
import { Clock } from '../../room/clock.tsx'
import controls from '../../ui/controls.module.css'
import { Board2048 } from '../board.tsx'
import { Pad } from '../pad.tsx'
import { points, spokenTurn } from '../spoken.ts'
import { useMoves } from '../use-moves.ts'
import { Others } from './others.tsx'
import styles from './room.module.css'
import { usePlayback } from './use-playback.ts'
import { useRoomBoard } from './use-room-board.ts'
import { stateText } from './words.ts'

interface Props {
  view: RoomView2048
  phase: Extract<RoomPhase2048, { name: 'playing' | 'closing' }>
  offset: number
  lost: boolean
  refusals: number
  send(message: ClientMessage2048): boolean
}

/** A round under way: the own board while it lasts, and after that those of the others. */
export function Round(props: Props) {
  const { view } = props
  const { board } = view
  return (
    <>
      {board?.state === 'open' ? (
        <Playing {...props} board={board} />
      ) : (
        <Watching {...props} own={board} />
      )}
      <News view={view} />
    </>
  )
}

function Playing(props: Props & { board: BoardView2048 }) {
  const { view, phase, board, offset, lost, refusals, send } = props
  const until = phase.name === 'playing' ? phase.until : null
  const own = useRoomBoard({
    view,
    board,
    round: phase.round,
    until,
    open: phase.name === 'playing',
    offset,
    lost,
    refusals,
    send,
  })
  const swipe = useMoves(own.move)
  const { grid, turn } = own
  return (
    <div className={styles.round}>
      <div className={styles.info}>
        <dl className={styles.scores}>
          <div>
            <dt>Score</dt>
            <dd>{points(grid.score)}</dd>
          </div>
          <Aim config={view.config} n={grid.n} until={until} offset={offset} />
        </dl>
      </div>
      <Others boards={view.others} players={view.players} you={view.you} />
      <div className={styles.field} {...swipe}>
        <Board2048 cells={grid.cells} tiles={own.tiles} />
        <Pad move={own.move} />
        <div className={styles.line}>
          <p role="status">{lineOf(own, phase, lost)}</p>
          <EndRound view={view} offset={offset} send={send} />
        </div>
      </div>
      <p className="sr-only" aria-live="polite">
        {turn && spokenTurn(turn, own.tiles, turn.direction)}
      </p>
    </div>
  )
}

function lineOf(
  { playing, timeUp }: ReturnType<typeof useRoomBoard>,
  phase: Props['phase'],
  lost: boolean,
): string {
  if (phase.name === 'closing' || timeUp) return 'The round is over. Counting'
  if (lost) return 'Play on. Your moves are sent once you are connected again'
  return playing ? '' : 'Your board is done'
}

/** What the round is about: the time, the moves that are left, or the tile to make. */
function Aim({
  config,
  n,
  until,
  offset,
}: {
  config: RoomConfig2048
  n: number | null
  until: number | null
  offset: number
}) {
  switch (config.mode) {
    case 'race':
      return <Figure name="First to">{tileNumber(config.tile)}</Figure>
    case 'time':
      return (
        <Figure name="Time left">
          {until === null ? (
            '0:00'
          ) : (
            <Clock until={until} offset={offset} className={styles.clock} />
          )}
        </Figure>
      )
    case 'moves':
      return n === null ? (
        <Figure name="Moves">{config.moves}</Figure>
      ) : (
        <Figure name="Moves left">{Math.max(0, config.moves - n)}</Figure>
      )
    case 'long':
      return (
        <Figure name="Ends when">
          <span className={styles.words}>
            {config.end === 'first' ? 'one is stuck' : 'all are stuck'}
          </span>
        </Figure>
      )
    default:
      return config satisfies never
  }
}

function Figure({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div>
      <dt>{name}</dt>
      <dd>{children}</dd>
    </div>
  )
}

function Watching({ view, phase, offset, send, own }: Props & { own: BoardView2048 | null }) {
  // The own one comes last, to look at it once more.
  const boards = own ? [...view.others, own] : view.others
  // Whoever leads when the watching begins. Jumping to each new leader would be hard to follow.
  const [chosen, setChosen] = useState(view.others[0]?.seat)
  const shown = boards.find(({ seat }) => seat === chosen) ?? boards[0]
  const until = phase.name === 'playing' ? phase.until : null
  const player = view.players.find(({ seat }) => seat === shown?.seat)
  const name = shown?.seat === view.you ? 'You' : (player?.name ?? '')
  return (
    <div className={styles.round}>
      <div className={styles.info}>
        <dl className={styles.scores}>
          {shown && <Figure name={name}>{points(shown.score)}</Figure>}
          <Aim config={view.config} n={null} until={until} offset={offset} />
        </dl>
      </div>
      <Others
        boards={boards}
        players={view.players}
        you={view.you}
        chosen={shown?.seat}
        onChoose={setChosen}
      />
      <div className={styles.field}>
        {shown && <Watched key={shown.seat} board={shown} />}
        <div className={styles.line}>
          <p role="status">{watchLine(view, phase, own)}</p>
          <EndRound view={view} offset={offset} send={send} />
        </div>
      </div>
    </div>
  )
}

function Watched({ board }: { board: BoardView2048 }) {
  const { grid, tiles } = usePlayback(board)
  return <Board2048 cells={grid.cells} tiles={tiles} />
}

function watchLine(
  { you, players }: RoomView2048,
  phase: Props['phase'],
  own: BoardView2048 | null,
): string {
  if (phase.name === 'closing') return 'The round is over. Counting'
  if (own) {
    const state = stateText(own)
    return `You: ${state}, ${points(own.score)} points. The others play on`
  }
  const me = players.find(({ seat }) => seat === you)
  if (!me?.watching) return 'You are watching, and play from the next round'
  const playing = players.filter(({ watching }) => !watching).length
  return playing >= MAX_PLAYERS
    ? 'You are watching. All eight places are taken'
    : 'You are watching'
}

/** For the host, once nobody has moved for so long that the others need not wait any more. */
function EndRound({ view, offset, send }: Pick<Props, 'view' | 'offset' | 'send'>) {
  const from = view.mayEndFrom
  const [, look] = useState(0)
  useEffect(() => {
    if (from === null) return
    // Longer than a timer can be. The next view asks again.
    const wait = Math.min(Math.max(0, from - Date.now() - offset), 2 ** 31 - 1)
    const timer = setTimeout(() => look((n) => n + 1), wait)
    return () => clearTimeout(timer)
  }, [from, offset])
  if (from === null || Date.now() + offset < from) return null
  return (
    <button type="button" className={controls.button} onClick={() => send({ type: 'end' })}>
      End the round
    </button>
  )
}

/** Only what counts, since seven scores that change every two seconds would drown everything. */
function News({ view: { board, others, players, you } }: { view: RoomView2048 }) {
  const nameOf = (seat: number) =>
    seat === you ? 'You' : (players.find((player) => player.seat === seat)?.name ?? '')
  const boards = board ? [board, ...others] : others
  const leader = boards.reduce<BoardView2048 | undefined>(
    (best, next) => (next.score > (best?.score ?? 0) ? next : best),
    undefined,
  )
  const done = others.filter(({ state }) => state !== 'open')
  return (
    <>
      <p className="sr-only" aria-live="polite">
        {leader && `${nameOf(leader.seat)} ${leader.seat === you ? 'lead' : 'leads'}`}
      </p>
      <p className="sr-only" aria-live="polite">
        {done.map((other) => `${nameOf(other.seat)}: ${stateText(other)}`).join('. ')}
      </p>
    </>
  )
}

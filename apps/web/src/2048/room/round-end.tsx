import {
  type BoardView2048,
  type ClientMessage2048,
  type RoomPhase2048,
  type RoomView2048,
  roundsOf,
  tileNumber,
} from '@games/core'
import type { CSSProperties } from 'react'
import { Seconds } from '../../room/clock.tsx'
import shared from '../../room/room.module.css'
import controls from '../../ui/controls.module.css'
import { Dialog } from '../../ui/dialog.tsx'
import { Board2048 } from '../board.tsx'
import { points } from '../spoken.ts'
import { tilesOf } from '../tiles.ts'
import styles from './room.module.css'
import { useMayEnd } from './use-may-end.ts'
import { stateText } from './words.ts'

interface Props {
  view: RoomView2048
  phase: Extract<RoomPhase2048, { name: 'reveal' | 'results' }>
  offset: number
  send(message: ClientMessage2048): boolean
}

const joined = new Intl.ListFormat('en')

/** Between two rounds, and at the end: who won, all boards, and how everyone stands. */
export function RoundEnd({ view, phase, offset, send }: Props) {
  const { board, others, players, you, config, table, rounds } = view
  const nameOf = (seat: number) => players.find((player) => player.seat === seat)?.name ?? ''
  const over = phase.name === 'results'
  const boards = (board ? [board, ...others] : others).toSorted(
    (a, b) => Number(b.won) - Number(a.won) || b.score - a.score,
  )
  const winners = over
    ? table.filter(({ place, wins }) => place === 1 && wins > 0).map(({ seat }) => seat)
    : boards.filter(({ won }) => won).map(({ seat }) => seat)
  return (
    <div className={shared.results}>
      <section>
        <div role="status">
          <h2>{headline(winners.map(nameOf), phase, boards)}</h2>
        </div>
        {phase.name === 'reveal' && (
          <Next view={view} until={phase.until} offset={offset} send={send} />
        )}
        {over && <Again view={view} nameOf={nameOf} send={send} />}
      </section>
      <section aria-labelledby="boards">
        <h2 id="boards">{rounds.length > 1 ? `Boards of round ${rounds.length}` : 'Boards'}</h2>
        <ul className={styles.ended}>
          {boards.map((shown) => (
            <li key={shown.seat} style={{ '--side': '148px' } as CSSProperties}>
              <h3>
                {nameOf(shown.seat)}
                {shown.seat === you && <span className={shared.muted}> (you)</span>}
              </h3>
              <p>
                {points(shown.score)} points
                <span className={shared.muted}>{after(shown)}</span>
              </p>
              <Board2048 cells={shown.cells} tiles={tilesOf(shown)} />
            </li>
          ))}
        </ul>
      </section>
      {roundsOf(config) > 1 && (
        <section aria-labelledby="standings">
          <h2 id="standings">Standings</h2>
          <div className={shared.scroll}>
            <table className={shared.table} aria-labelledby="standings">
              <thead>
                <tr>
                  <th scope="col" className={shared.text}>
                    Place
                  </th>
                  <th scope="col" className={shared.text}>
                    Player
                  </th>
                  <th scope="col">Rounds won</th>
                  {rounds.map((_, i) => (
                    <th key={i} scope="col">
                      Round {i + 1}
                    </th>
                  ))}
                  <th scope="col">Points</th>
                </tr>
              </thead>
              <tbody>
                {table.map(({ seat, place, wins, total }) => (
                  <tr key={seat} className={seat === you ? shared.you : undefined}>
                    <td className={shared.text}>{place}</td>
                    <th scope="row" className={shared.text}>
                      {nameOf(seat)}
                    </th>
                    <td>{wins}</td>
                    {rounds.map(({ scores }, i) => (
                      <td key={i}>{scores[seat] === undefined ? '–' : points(scores[seat])}</td>
                    ))}
                    <td>{points(total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  )
}

const after = (board: BoardView2048) => (stateText(board) ? `, ${stateText(board)}` : '')

function headline(
  winners: readonly string[],
  phase: Props['phase'],
  boards: readonly BoardView2048[],
): string {
  if (phase.name === 'results' && phase.cutShort) return 'The game ended early'
  const [only] = winners
  if (only === undefined) return 'Nobody has won'
  const made = boards.find(({ won, state }) => won && state === 'made')
  if (phase.name === 'reveal' && made) return `${only} made ${tileNumber(made.top)} first`
  const what = phase.name === 'reveal' ? ' the round' : ''
  return winners.length === 1
    ? `${only} wins${what}`
    : `${joined.format(winners)} share first place`
}

function Next({
  view: { host, you, enough, mayEndFrom },
  until,
  offset,
  send,
}: Pick<Props, 'view' | 'offset' | 'send'> & { until: number }) {
  const mayEnd = useMayEnd(mayEndFrom, offset)
  return (
    <div className={shared.share}>
      <span className={shared.muted}>
        {enough ? (
          <>
            Next round in <Seconds until={until} offset={offset} />
          </>
        ) : (
          'The next round begins when two players are here'
        )}
      </span>
      {host === you && enough && (
        <button type="button" className={controls.button} onClick={() => send({ type: 'next' })}>
          Go on now
        </button>
      )}
      {mayEnd && (
        <Dialog button="End the game" className={controls.button} title="End the game?">
          <p>It ends here for everyone, and does not count for the leaderboard.</p>
          <form method="dialog" className={styles.choice}>
            <button
              type="submit"
              className={controls.danger}
              onClick={() => send({ type: 'next' })}
            >
              End it for everyone
            </button>
            <button type="submit" className={controls.button}>
              Keep waiting
            </button>
          </form>
        </Dialog>
      )}
    </div>
  )
}

function Again({
  view: { host, you, enough },
  nameOf,
  send,
}: Pick<Props, 'view' | 'send'> & { nameOf(seat: number): string }) {
  if (host !== you) {
    return <p className={shared.muted}>Waiting for {nameOf(host ?? -1)} to start again</p>
  }
  return (
    <div className={shared.share}>
      <button
        type="button"
        className={controls.primary}
        disabled={!enough}
        onClick={() => send({ type: 'start' })}
      >
        Play again
      </button>
      {!enough && <span className={shared.muted}>Waiting for one more player</span>}
    </div>
  )
}

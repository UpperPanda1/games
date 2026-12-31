import { type BoardView, dayOf, type RoomView } from '@games/core'
import { longDate } from '../lib/dates.ts'
import { Board } from '../ui/board.tsx'
import controls from '../ui/controls.module.css'
import { Seconds } from './clock.tsx'
import styles from './room.module.css'
import { Standings } from './standings.tsx'
import type { LiveRoom } from './use-room.ts'

interface Props {
  view: RoomView
  until: number
  offset: number
  send: LiveRoom['send']
}

export function Reveal({ view, until, offset, send }: Props) {
  const { answer, board, others, players, host, you, phase, config } = view
  const boards = (board ? [board, ...others] : others).toSorted(
    (a, b) => Number(b.seat === you) - Number(a.seat === you) || (b.points ?? 0) - (a.points ?? 0),
  )
  const last = 'round' in phase && phase.round + 1 >= config.rounds
  const nameOf = (seat: number) => players.find((player) => player.seat === seat)?.name ?? ''
  return (
    <div className={styles.over}>
      <div className={styles.answer}>
        <p role="status">
          The word was <strong>{answer?.answer.toUpperCase()}</strong>
          {answer && answer.no !== null && (
            <span className={styles.muted}>
              #{answer.no}, {longDate(dayOf(answer.no))}
            </span>
          )}
        </p>
        <div className={styles.share}>
          <span className={styles.muted}>
            {last ? 'Results' : 'Next round'} in <Seconds until={until} offset={offset} />
          </span>
          {host === you && (
            <button
              type="button"
              className={controls.button}
              onClick={() => send({ type: 'next' })}
            >
              Go on now
            </button>
          )}
        </div>
      </div>
      <ul className={styles.boards}>
        {boards.map((shown) => (
          <li key={shown.seat}>
            <h3>{nameOf(shown.seat)}</h3>
            <p>{outcome(shown)}</p>
            <Board small guesses={shown.guesses ?? []} marks={shown.marks ?? []} />
          </li>
        ))}
      </ul>
      <section>
        <h2>Standings</h2>
        <Standings view={view} />
      </section>
    </div>
  )
}

function outcome({ points, count }: BoardView): string {
  if (points) return `${points} points`
  return count === 0 ? 'No guess' : 'Not solved'
}

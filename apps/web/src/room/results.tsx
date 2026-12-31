import { MIN_PLAYERS, type RoomView } from '@games/core'
import controls from '../ui/controls.module.css'
import styles from './room.module.css'
import { Standings } from './standings.tsx'
import type { LiveRoom } from './use-room.ts'

interface Props {
  view: RoomView
  cutShort: boolean
  send: LiveRoom['send']
}

export function Results({ view, cutShort, send }: Props) {
  const { table, players, rounds, host, you } = view
  const nameOf = (seat: number) => players.find((player) => player.seat === seat)?.name ?? ''
  const winners = table.filter((row) => row.place === 1).map((row) => nameOf(row.seat))
  const enough = players.filter((player) => player.here).length >= MIN_PLAYERS
  return (
    <div className={styles.results}>
      <section>
        <h2>{headline(winners, cutShort)}</h2>
        <Standings view={view} />
      </section>
      <section>
        <h2 id="rounds">Guesses in each round</h2>
        <div className={styles.scroll}>
          <table className={styles.table} aria-labelledby="rounds">
            <thead>
              <tr>
                <th scope="col" className={styles.text}>
                  Word
                </th>
                {table.map(({ seat }) => (
                  <th key={seat} scope="col">
                    {nameOf(seat)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rounds.map(({ answer, solvedIn }) => (
                <tr key={answer}>
                  <th scope="row" className={styles.text}>
                    {answer.toUpperCase()}
                  </th>
                  {table.map(({ seat }) => (
                    <td key={seat}>{cell(solvedIn[seat])}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      {host === you ? (
        <div className={styles.share}>
          <button
            type="button"
            className={controls.primary}
            disabled={!enough}
            onClick={() => send({ type: 'start' })}
          >
            Play again
          </button>
          {!enough && <span className={styles.muted}>Everyone else has left</span>}
        </div>
      ) : (
        <p className={styles.muted}>Waiting for {nameOf(host ?? -1)} to start again</p>
      )}
    </div>
  )
}

function headline(winners: string[], cutShort: boolean): string {
  if (cutShort) return 'The game ended early'
  const [only] = winners
  return winners.length === 1 ? `${only} wins` : `${winners.join(' and ')} share first place`
}

/** Undefined means that the player was not there yet, and 0 that they missed the word. */
function cell(solvedIn: number | undefined): string {
  if (solvedIn === undefined) return '–'
  return solvedIn === 0 ? 'X' : String(solvedIn)
}

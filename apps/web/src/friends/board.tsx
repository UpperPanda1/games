import type { Person, Ranked } from '@games/core'
import { useState } from 'react'
import controls from '../ui/controls.module.css'
import styles from './friends.module.css'

export interface Column<By extends string, P> {
  by: By
  label: string
  note: string
  show(value: number, person: P): string
}

interface Props<By extends string, P> {
  /** The first one ranks until the player chooses another. */
  columns: readonly [Column<By, P>, ...Column<By, P>[]]
  you: P
  friends: readonly P[]
  figure(by: By, person: P): number | null
  rank(by: By, people: readonly P[]): Ranked<P>[]
  /** The figure for which less is better. */
  lowWins?: By
  /** Finished games before an average has a place. */
  enough: number
  /** What the games are called. */
  games: string
}

/** Everyone with every figure. The heading of a column ranks by it. */
export function Board<By extends string, P extends Person & { played: number }>({
  columns,
  you,
  friends,
  figure,
  rank,
  lowWins,
  enough,
  games,
}: Props<By, P>) {
  const [chosen, setChosen] = useState(columns[0])
  const { by } = chosen
  const people = [you, ...friends]
  return (
    <section className={controls.panel} aria-labelledby="board">
      <h2 id="board">Leaderboard</h2>
      <div className={styles.scroll}>
        <table className={styles.board} aria-labelledby="board">
          <thead>
            <tr>
              <th scope="col">
                <span className="sr-only">Place</span>
              </th>
              <th scope="col">Player</th>
              {columns.map((column) => (
                <th
                  key={column.by}
                  scope="col"
                  aria-sort={
                    column.by !== by ? undefined : by === lowWins ? 'ascending' : 'descending'
                  }
                >
                  <button type="button" onClick={() => setChosen(column)}>
                    {column.label}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rank(by, people).map(({ person, place }) => (
              <tr key={person.username} data-you={person === you || undefined}>
                <td>
                  {place !== null && (
                    <span className={styles.place} data-place={place}>
                      {place}
                    </span>
                  )}
                </td>
                <th scope="row">{person === you ? 'You' : person.name}</th>
                {columns.map((column) => {
                  const value = figure(column.by, person)
                  return (
                    <td key={column.by} data-chosen={column.by === by || undefined}>
                      {value === null ? '–' : column.show(value, person)}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={styles.note} role="status">
        {chosen.note}
        {people.some(({ played }) => played < enough) &&
          ` A dash means fewer than ${enough} finished ${games}.`}
      </p>
    </section>
  )
}

import { type Circle, ENOUGH_GAMES, type Friend, figure, type Ranking, rank } from '@games/core'
import { useState } from 'react'
import controls from '../ui/controls.module.css'
import styles from './friends.module.css'

interface Column {
  by: Ranking
  label: string
  note: string
  show(value: number, person: Friend): string
}

const COLUMNS: readonly Column[] = [
  {
    by: 'week',
    label: 'This week',
    note: 'Points for solving: 6 with one guess, down to 1 with six. The first 10 puzzles of a day count. Starts again on Monday, 0:00 UTC.',
    show: String,
  },
  {
    by: 'average',
    label: 'Average',
    note: 'Guesses for each puzzle, a miss as 7.',
    show: (value) => value.toFixed(2),
  },
  {
    by: 'solved',
    label: 'Solved',
    note: 'Puzzles solved, of all that were finished.',
    show: (value, { played }) => `${value.toLocaleString('en')} of ${played.toLocaleString('en')}`,
  },
  {
    by: 'rate',
    label: 'Success',
    note: 'The share of finished puzzles that were solved.',
    show: (value) => `${Math.round(value)}%`,
  },
  {
    by: 'streak',
    label: 'Best streak',
    note: 'The most puzzles solved in a row.',
    show: (value) => value.toLocaleString('en'),
  },
  {
    by: 'rooms',
    label: 'Rooms won',
    note: 'Games in live rooms that at least two people with an account finished.',
    show: (value, { roomsPlayed }) => (roomsPlayed === 0 ? '0' : `${value} of ${roomsPlayed}`),
  },
]

/** Everyone with every figure. The heading of a column ranks by it. */
export function Leaderboard({ circle: { you, friends } }: { circle: Circle }) {
  const [by, setBy] = useState<Ranking>('week')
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
              {COLUMNS.map((column) => (
                <th
                  key={column.by}
                  scope="col"
                  aria-sort={
                    column.by !== by ? undefined : by === 'average' ? 'ascending' : 'descending'
                  }
                >
                  <button type="button" onClick={() => setBy(column.by)}>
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
                {COLUMNS.map((column) => {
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
        {COLUMNS.find((column) => column.by === by)?.note}
        {people.some(({ played }) => played < ENOUGH_GAMES) &&
          ` A dash means fewer than ${ENOUGH_GAMES} finished puzzles.`}
      </p>
    </section>
  )
}

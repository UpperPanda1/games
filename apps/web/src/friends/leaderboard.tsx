import { type Circle, ENOUGH_GAMES, type Friend, type Ranking, rank } from '@games/core'
import { useState } from 'react'
import { Link } from 'react-router'
import { Choices } from '../ui/choices.tsx'
import controls from '../ui/controls.module.css'
import styles from './friends.module.css'

interface Kind {
  value: Ranking
  label: string
  note: string
  show(value: number, person: Friend): string
}

const few = `Everyone with ${ENOUGH_GAMES} finished puzzles has a place.`

const KINDS: readonly Kind[] = [
  {
    value: 'week',
    label: 'This week',
    note: 'Points for solving: 6 with one guess, down to 1 with six. The first 10 puzzles of a day count. Starts again on Monday, 0:00 UTC.',
    show: (value) => `${value} ${value === 1 ? 'point' : 'points'}`,
  },
  {
    value: 'average',
    label: 'Average',
    note: `Guesses for each puzzle, a miss as 7. ${few}`,
    show: (value) => value.toFixed(2),
  },
  {
    value: 'solved',
    label: 'Solved',
    note: 'All puzzles solved so far.',
    show: (value) => value.toLocaleString('en'),
  },
  {
    value: 'rate',
    label: 'Success',
    note: `The share of finished puzzles that were solved. ${few}`,
    show: (value) => `${Math.floor(value * 100)}%`,
  },
  {
    value: 'streak',
    label: 'Best streak',
    note: 'The most puzzles solved in a row.',
    show: (value) => value.toLocaleString('en'),
  },
  {
    value: 'rooms',
    label: 'Rooms won',
    note: 'Games in live rooms that at least two people with an account finished.',
    show: (value, { roomsPlayed }) => `${value} of ${roomsPlayed}`,
  },
]

export function Leaderboard({ circle: { you, friends } }: { circle: Circle }) {
  const [kind, setKind] = useState<Ranking>('week')
  const chosen = KINDS.find(({ value }) => value === kind)
  return (
    <section className={controls.panel} aria-labelledby="board">
      <h2 id="board">Leaderboard</h2>
      <Choices
        legend="Ranked by"
        name="board"
        value={kind}
        options={KINDS}
        onChange={(value) => setKind(value)}
      />
      <p className={styles.note}>{chosen?.note}</p>
      <table className={styles.board} aria-labelledby="board">
        <thead className="sr-only">
          <tr>
            <th scope="col">Place</th>
            <th scope="col">Player</th>
            <th scope="col">{chosen?.label}</th>
          </tr>
        </thead>
        <tbody>
          {rank(kind, [you, ...friends]).map(({ person, value, place }) => (
            <tr key={person.username} data-you={person === you || undefined}>
              <td>
                <span className={styles.place} data-place={place ?? undefined}>
                  {place ?? '–'}
                </span>
              </td>
              <th scope="row">
                {person === you ? (
                  'You'
                ) : (
                  <Link to={`/friends/${person.username}`}>{person.name}</Link>
                )}
              </th>
              <td>
                {value === null
                  ? `${person.played} of ${ENOUGH_GAMES} puzzles`
                  : chosen?.show(value, person)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

import { type Circle, ENOUGH_GAMES, type Friend, figure, type Ranking, rank } from '@games/core'
import { Board, type Column } from './board.tsx'

const COLUMNS: readonly [Column<Ranking, Friend>, ...Column<Ranking, Friend>[]] = [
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

export function Leaderboard({ circle: { you, friends } }: { circle: Circle }) {
  return (
    <Board<Ranking, Friend>
      columns={COLUMNS}
      you={you}
      friends={friends}
      figure={figure}
      rank={rank}
      lowWins="average"
      enough={ENOUGH_GAMES}
      games="puzzles"
    />
  )
}

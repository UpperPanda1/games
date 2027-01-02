import {
  type Board2048,
  ENOUGH_GAMES_2048,
  type Friend2048,
  figure2048,
  type Ranking2048,
  rank2048,
  tileNumber,
} from '@games/core'
import { Board, type Column } from '../friends/board.tsx'
import { useOwn } from '../lib/friends.ts'
import controls from '../ui/controls.module.css'

const whole = (value: number) => Math.round(value).toLocaleString('en')

const COLUMNS: readonly [Column<Ranking2048, Friend2048>, ...Column<Ranking2048, Friend2048>[]] = [
  {
    by: 'week',
    label: 'This week',
    note: 'The best score of a game that ended this week. Starts again on Monday, 0:00 UTC.',
    show: whole,
  },
  {
    by: 'best',
    label: 'Best score',
    note: 'The best score of any game that has ended.',
    show: whole,
  },
  {
    by: 'top',
    label: 'Highest tile',
    note: 'The highest tile of any game that has ended.',
    show: (value) => (value === 0 ? '0' : String(tileNumber(value))),
  },
  { by: 'average', label: 'Average', note: 'Points for each game.', show: whole },
  {
    by: 'played',
    label: 'Games',
    note: 'Games that have ended. One that was put away counts from a tile of 128.',
    show: whole,
  },
  {
    by: 'rooms',
    label: 'Room wins',
    note: 'Games won in rooms with at least one other account.',
    show: whole,
  },
]

/** The figures of 2048 come by themselves. Friends and requests are those of the whole site. */
export function Leaderboard2048() {
  const { data, error, refetch } = useOwn<Board2048>('/api/friends/boards/2048', ['2048'])
  if (data) {
    return (
      <Board<Ranking2048, Friend2048>
        columns={COLUMNS}
        you={data.you}
        friends={data.friends}
        figure={figure2048}
        rank={rank2048}
        enough={ENOUGH_GAMES_2048}
        games="games"
      />
    )
  }
  return (
    <section className={controls.panel}>
      <h2>Leaderboard</h2>
      {error ? (
        <>
          <p>{error.message}.</p>
          <button type="button" className={controls.button} onClick={() => refetch()}>
            Try again
          </button>
        </>
      ) : (
        <p>Loading</p>
      )}
    </section>
  )
}

import {
  byRepeatedLetter,
  dayOf,
  ENOUGH_TO_JUDGE,
  type FinishedGame,
  MAX_GUESSES,
  openings,
  type Statistics,
  statistics,
} from '@games/core'
import { type CSSProperties, type ReactNode, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { PackProblem } from '../app/problem.tsx'
import { localDayNumber, longDate } from '../lib/dates.ts'
import { finishedGames } from '../lib/finished-games.ts'
import { useGames } from '../lib/games.ts'
import { usePack } from '../lib/queries.ts'
import controls from '../ui/controls.module.css'
import styles from './stats.module.css'
import { Trend } from './trend.tsx'

export function StatsPage() {
  const pack = usePack()
  const games = useGames()
  const finished = useMemo(
    () => (pack.data ? finishedGames(games, pack.data) : []),
    [games, pack.data],
  )

  if (pack.problem) return <PackProblem pack={pack} />
  if (!pack.data) return <main className={styles.page} aria-busy="true" />
  return (
    <main className={styles.page}>
      <title>Stats</title>
      <h1>Stats</h1>
      {finished.length === 0 ? (
        <div className={styles.empty}>
          <p>Nothing here yet. Your results appear after the first finished game.</p>
          <Link className={controls.primary} to="/archive">
            Pick a puzzle
          </Link>
        </div>
      ) : (
        <Results finished={finished} count={pack.data.count} />
      )}
    </main>
  )
}

function Results({ finished, count }: { finished: FinishedGame[]; count: number }) {
  const today = localDayNumber(Date.now())
  const stats = useMemo(
    () => statistics(finished, { count, today, dayNumber: localDayNumber }),
    [finished, count, today],
  )
  return (
    <>
      <Figures stats={stats} />
      <Spread stats={stats} />
      <Trend finished={finished} />
      <FirstWords finished={finished} />
      <RepeatedLetters finished={finished} />
      <Years stats={stats} />
      <Recent finished={finished} />
    </>
  )
}

function Figures({ stats }: { stats: Statistics }) {
  const { played, won, average, dayStreak, winStreak, months } = stats
  return (
    <dl className={styles.figures}>
      <Figure name="Games finished">{played.toLocaleString('en')}</Figure>
      <Figure name="Solved">{Math.round((100 * won) / played)}%</Figure>
      <Figure name="Average guesses" note="A miss counts as 7">
        {average?.toFixed(2)}
      </Figure>
      <Figure name="Days in a row" note={`Best ${dayStreak.best}`}>
        {dayStreak.current}
      </Figure>
      <Figure name="Solved in a row" note={`Best ${winStreak.best}`}>
        {winStreak.current}
      </Figure>
      <Figure name="Full months" note={`Of ${months.total}`}>
        {months.completed}
      </Figure>
    </dl>
  )
}

function Figure({ name, note, children }: { name: string; note?: string; children: ReactNode }) {
  return (
    <div>
      <dt>{name}</dt>
      <dd>
        {children}
        {note && <small>{note}</small>}
      </dd>
    </div>
  )
}

/** One bar for each number of guesses, with its count beside it, so no axis is needed. */
function Spread({ stats: { spread, played, won } }: { stats: Statistics }) {
  const missed = played - won
  const most = Math.max(...spread, missed)
  const rows = [
    ...spread.map((games, i) => ({ label: String(i + 1), games, spoken: `Solved in ${i + 1}` })),
    { label: 'X', games: missed, spoken: 'Not solved' },
  ]
  return (
    <section aria-labelledby="spread">
      <h2 id="spread">Guesses needed</h2>
      <ol className={styles.bars}>
        {rows.map(({ label, games, spoken }, i) => (
          <li key={label}>
            <span aria-hidden="true">{label}</span>
            <span className={styles.track} aria-hidden="true">
              <span
                className={i === MAX_GUESSES ? `${styles.bar} ${styles.missed}` : styles.bar}
                style={{ '--share': games / most } as CSSProperties}
              />
              {games}
            </span>
            <span className="sr-only">
              {spoken}: {games}
            </span>
          </li>
        ))}
      </ol>
    </section>
  )
}

function FirstWords({ finished }: { finished: FinishedGame[] }) {
  const words = useMemo(() => openings(finished), [finished])
  if (words.length === 0) return null
  return (
    <section aria-labelledby="first-words">
      <h2 id="first-words">First words</h2>
      <p className={styles.note}>Words you began {ENOUGH_TO_JUDGE} or more games with.</p>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">Word</th>
            <th scope="col">Games</th>
            <th scope="col">Average</th>
          </tr>
        </thead>
        <tbody>
          {words.map(({ word, times, average }) => (
            <tr key={word}>
              <th scope="row">{word.toUpperCase()}</th>
              <td>{times.toLocaleString('en')}</td>
              <td>{average.toFixed(2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

function RepeatedLetters({ finished }: { finished: FinishedGame[] }) {
  const { repeated, others } = useMemo(() => byRepeatedLetter(finished), [finished])
  if (Math.min(repeated.played, others.played) < ENOUGH_TO_JUDGE) return null
  const rows = [
    { name: 'A letter twice or more', ...repeated },
    { name: 'Five different letters', ...others },
  ]
  return (
    <section aria-labelledby="repeated">
      <h2 id="repeated">Repeated letters</h2>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">Answer</th>
            <th scope="col">Games</th>
            <th scope="col">Solved</th>
            <th scope="col">Average</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ name, played, won, average }) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              <td>{played.toLocaleString('en')}</td>
              <td>{Math.round((100 * won) / played)}%</td>
              <td>{average?.toFixed(2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

function Years({ stats }: { stats: Statistics }) {
  return (
    <section aria-labelledby="years">
      <h2 id="years">By year of the puzzle</h2>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">Year</th>
            <th scope="col">Finished</th>
            <th scope="col">Average</th>
          </tr>
        </thead>
        <tbody>
          {stats.years.map(({ year, finished, total, average }) => (
            <tr key={year}>
              <th scope="row">
                <Link to={`/archive?m=${year}-12`}>{year}</Link>
              </th>
              <td>
                {finished} of {total}
              </td>
              <td>{average?.toFixed(2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

const FEW = 10
const MORE = 50

function Recent({ finished }: { finished: FinishedGame[] }) {
  const [shown, setShown] = useState(FEW)
  return (
    <section aria-labelledby="recent">
      <h2 id="recent">Latest games</h2>
      <ul className={styles.recent}>
        {finished.slice(0, shown).map(({ no, status, n }) => (
          <li key={no}>
            <Link to={`/play/past/${no}`}>#{no}</Link>
            <span className={styles.muted}>{longDate(dayOf(no))}</span>
            <span>{status === 'won' ? `Solved in ${n}` : 'Not solved'}</span>
          </li>
        ))}
      </ul>
      {finished.length > shown && (
        <button
          type="button"
          className={`${controls.button} ${styles.more}`}
          onClick={() => setShown(shown + MORE)}
        >
          Show more
        </button>
      )}
    </section>
  )
}

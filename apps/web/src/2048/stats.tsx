import {
  averagesOf,
  bestGames2048,
  byHighestTile,
  counts2048,
  type Result2048,
  statistics2048,
  tileNumber,
} from '@games/core'
import { type CSSProperties, useMemo } from 'react'
import { GameLink } from '../app/game-link.tsx'
import { type Games2048, useEnded2048 } from '../lib/games-2048.ts'
import { Chart } from '../stats/chart.tsx'
import { Figure } from '../stats/figure.tsx'
import styles from '../stats/stats.module.css'
import controls from '../ui/controls.module.css'

const whole = (value: number) => Math.round(value).toLocaleString('en')

/** The games that count, in the order in which they ended. */
function resultsOf(games: Games2048): Result2048[] {
  return [...games]
    .filter(([, game]) => counts2048(game))
    .map(([id, { score, top, n, at }]) => ({ id, score, top, n, at }))
    .sort((a, b) => a.at - b.at)
}

export function Stats2048() {
  const games = useEnded2048()
  const results = useMemo(() => resultsOf(games), [games])
  return (
    <main className={styles.page}>
      <title>Stats</title>
      <h1>Stats</h1>
      {results.length === 0 ? (
        <div className={styles.empty}>
          <p>Nothing here yet. Your results appear after the first game that has ended.</p>
          <GameLink className={controls.primary} to="/">
            Play 2048
          </GameLink>
        </div>
      ) : (
        <>
          <Figures results={results} />
          <Scores results={results} />
          <Best results={results} />
          <Tiles results={results} />
        </>
      )}
    </main>
  )
}

interface Props {
  results: readonly Result2048[]
}

function Figures({ results }: Props) {
  const { best, top, average, total, played, reached } = statistics2048(results)
  return (
    <dl className={styles.figures}>
      <Figure name="Best score">{whole(best)}</Figure>
      <Figure name="Highest tile">{tileNumber(top)}</Figure>
      <Figure name="Average score">{whole(average ?? 0)}</Figure>
      <Figure name="Games">{whole(played)}</Figure>
      <Figure name="Reached 2048" note={`${Math.round((100 * reached) / played)}% of games`}>
        {whole(reached)}
      </Figure>
      <Figure name="All points">{whole(total)}</Figure>
    </dl>
  )
}

/** The chart shows the latest games. More would be closer together than its points are wide. */
const SHOWN = 100
const WINDOW = 10

/** A round number at or above the highest score, for the top of the scale. */
function roundUp(value: number): number {
  const unit = 10 ** Math.floor(Math.log10(Math.max(value, 10)))
  return Math.ceil(value / unit) * unit
}

function Scores({ results }: Props) {
  const scores = results.slice(-SHOWN).map(({ score }) => score)
  if (scores.length < 2) return null
  const averages = averagesOf(
    results.map(({ score }) => score),
    WINDOW,
  )
  const shown = averages.slice(-SHOWN)
  const now = averages.at(-1)
  const both = shown.length > 1
  return (
    <section aria-labelledby="scores">
      <h2 id="scores">Scores over time</h2>
      <p className={styles.note}>
        {now === undefined
          ? `After ${WINDOW} games this shows your average too.`
          : `Your last ${WINDOW} games average ${whole(now)}, your best ${WINDOW} in a row ${whole(averages.reduce((a, b) => Math.max(a, b)))}.`}
      </p>
      {both && (
        <ul className={styles.legend}>
          <li>Average of {WINDOW} games</li>
          <li data-quiet>Each game</li>
        </ul>
      )}
      <Chart
        title="Scores over time"
        lines={both ? [{ values: scores, quiet: true }, { values: shown }] : [{ values: scores }]}
        low={0}
        high={roundUp(scores.reduce((a, b) => Math.max(a, b)))}
        show={whole}
        from={`Game ${whole(results.length - scores.length + 1)}`}
        to={`Game ${whole(results.length)}`}
      />
    </section>
  )
}

const FEW = 5
const date = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium' })

function Best({ results }: Props) {
  return (
    <section aria-labelledby="best">
      <h2 id="best">Best games</h2>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">Score</th>
            <th scope="col">Highest tile</th>
            <th scope="col">Moves</th>
            <th scope="col">Day</th>
          </tr>
        </thead>
        <tbody>
          {bestGames2048(results, FEW).map(({ id, score, top, n, at }) => (
            <tr key={id}>
              <th scope="row">{whole(score)}</th>
              <td>{tileNumber(top)}</td>
              <td>{whole(n)}</td>
              <td>{date.format(at)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

/** One bar for each tile, with its count beside it, as for the guesses of a word. */
function Tiles({ results }: Props) {
  const rows = byHighestTile(results)
  const most = Math.max(...rows.map(({ games }) => games))
  return (
    <section aria-labelledby="tiles">
      <h2 id="tiles">Highest tile of each game</h2>
      <ol className={`${styles.bars} ${styles.wide}`}>
        {rows.map(({ top, games }) => (
          <li key={top}>
            <span aria-hidden="true">{tileNumber(top)}</span>
            <span className={styles.track} aria-hidden="true">
              <span className={styles.bar} style={{ '--share': games / most } as CSSProperties} />
              {games}
            </span>
            <span className="sr-only">
              {tileNumber(top)}: {games} {games === 1 ? 'game' : 'games'}
            </span>
          </li>
        ))}
      </ol>
    </section>
  )
}

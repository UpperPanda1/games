import { type FinishedGame, movingAverage } from '@games/core'
import { type CSSProperties, useMemo } from 'react'
import styles from './stats.module.css'

const WINDOW = 30

/** One line for the average of the last 30 games, as it was after each game. */
export function Trend({ finished }: { finished: FinishedGame[] }) {
  const averages = useMemo(() => movingAverage(finished, WINDOW), [finished])
  const now = averages.at(-1)
  if (now === undefined || averages.length < 2) return null

  const best = averages.reduce((a, b) => Math.min(a, b))
  const worst = averages.reduce((a, b) => Math.max(a, b))
  const low = Math.floor(best * 2) / 2
  const high = Math.max(Math.ceil(worst * 2) / 2, low + 0.5)
  const fromTop = (average: number) => (high - average) / (high - low)
  // A share of the width and of the height, which the styles stretch over the chart.
  const points = averages.map((average, i) => `${i / (averages.length - 1)},${fromTop(average)}`)
  return (
    <section aria-labelledby="trend">
      <h2 id="trend">Average over time</h2>
      <p className={styles.note}>
        Your last {WINDOW} games average {now.toFixed(2)}, your best {WINDOW} in a row{' '}
        {best.toFixed(2)}. Lower is better.
      </p>
      <div className={styles.chart} aria-hidden="true">
        <span>{high.toFixed(1)}</span>
        <span>{low.toFixed(1)}</span>
        <div className={styles.plot} style={{ '--from-top': fromTop(now) } as CSSProperties}>
          <svg viewBox="0 0 1 1" preserveAspectRatio="none">
            <title>Average over time</title>
            <polyline points={points.join(' ')} />
          </svg>
        </div>
        <p>
          <span>Game {WINDOW}</span>
          <span>Game {finished.length.toLocaleString('en')}</span>
        </p>
      </div>
    </section>
  )
}

import { type FinishedGame, movingAverage } from '@games/core'
import { useMemo } from 'react'
import { Chart } from './chart.tsx'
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
  return (
    <section aria-labelledby="trend">
      <h2 id="trend">Average over time</h2>
      <p className={styles.note}>
        Your last {WINDOW} games average {now.toFixed(2)}, your best {WINDOW} in a row{' '}
        {best.toFixed(2)}. Lower is better.
      </p>
      <Chart
        title="Average over time"
        lines={[{ values: averages }]}
        low={low}
        high={high}
        show={(average) => average.toFixed(1)}
        from={`Game ${WINDOW}`}
        to={`Game ${finished.length.toLocaleString('en')}`}
      />
    </section>
  )
}

import type { CSSProperties } from 'react'
import styles from './stats.module.css'

export interface Line {
  /** One value for each step from left to right. */
  values: readonly number[]
  /** Stands behind the others, in gray. */
  quiet?: boolean
}

/** The last steps of all lines stand over each other, so a shorter one begins later. */
const stepsOf = (lines: readonly Line[]) => Math.max(...lines.map(({ values }) => values.length))

interface Props {
  title: string
  lines: readonly Line[]
  low: number
  high: number
  show(value: number): string
  /** The text under both ends. */
  from: string
  to: string
}

/** Lines over time, with the two ends of each scale. What they say also stands in words nearby. */
export function Chart({ title, lines, low, high, show, from, to }: Props) {
  const steps = stepsOf(lines)
  const fromTop = (value: number) => (high - value) / (high - low)
  // A share of the width and of the height, which the styles stretch over the chart.
  const points = (values: readonly number[]) =>
    values
      .map((value, i) => `${(steps - values.length + i) / (steps - 1)},${fromTop(value)}`)
      .join(' ')

  const now = lines.find(({ quiet }) => !quiet)?.values.at(-1)
  return (
    <div className={styles.chart} aria-hidden="true">
      <span>{show(high)}</span>
      <span>{show(low)}</span>
      <div
        className={styles.plot}
        style={{ '--from-top': now === undefined ? -1 : fromTop(now) } as CSSProperties}
        data-now={now !== undefined || undefined}
      >
        <svg viewBox="0 0 1 1" preserveAspectRatio="none">
          <title>{title}</title>
          {lines.map(({ values, quiet }, i) => (
            <polyline key={i} points={points(values)} data-quiet={quiet} />
          ))}
        </svg>
      </div>
      <p>
        <span>{from}</span>
        <span>{to}</span>
      </p>
    </div>
  )
}

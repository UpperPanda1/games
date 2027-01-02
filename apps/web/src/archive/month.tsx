import { answerAt, dayOf, numberOf, type Pack, statusOf } from '@games/core'
import { memo } from 'react'
import { Link } from 'react-router'
import { at, WORDS } from '../app/games.ts'
import type { Games } from '../lib/games.ts'
import styles from './archive.module.css'

export const MONTH_NAMES = Array.from({ length: 12 }, (_, month) =>
  new Date(Date.UTC(2021, month)).toLocaleDateString('en', { month: 'long', timeZone: 'UTC' }),
)
const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

/** 0 for Sunday to 6, as people in the browser's region start their week. */
const FIRST_WEEKDAY = (() => {
  const locale: Intl.Locale & { getWeekInfo?: () => { firstDay: number } } = new Intl.Locale(
    navigator.language,
  )
  return (locale.getWeekInfo?.().firstDay ?? 7) % 7
})()

const SPOKEN_DATE = new Intl.DateTimeFormat('en-GB', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})

export type DayState = { look: 'won' | 'lost' | 'started' | 'open'; text: string }

export function dayState(games: Games, pack: Pack, no: number): DayState {
  const guesses = games.get(no)?.guesses ?? []
  const answer = answerAt(pack, no)
  if (guesses.length === 0 || answer === null) return { look: 'open', text: 'not played' }
  const count = `${guesses.length} ${guesses.length === 1 ? 'guess' : 'guesses'}`
  switch (statusOf(guesses, answer)) {
    case 'won':
      return { look: 'won', text: `solved in ${count}` }
    case 'lost':
      return { look: 'lost', text: 'not solved' }
    case 'playing':
      return { look: 'started', text: `in progress, ${count}` }
  }
}

interface Props {
  year: number
  /** 0 for January to 11. */
  month: number
  /** Shown on phones, where only one month fits. */
  current: boolean
  pack: Pack
  games: Games
  /** The one day that Tab stops at. Arrow keys move on from there. */
  tabStop: number
  /** With a filter on, days that look different step back. */
  only: DayState['look'] | null
}

export const Month = memo(function Month(props: Props) {
  const { year, month, current, pack, games, tabStop, only } = props
  const first = new Date(Date.UTC(year, month, 1))
  const length = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  const offset = (first.getUTCDay() - FIRST_WEEKDAY + 7) % 7
  const iso = first.toISOString().slice(0, 8)
  return (
    <section
      className={styles.month}
      data-current={current || undefined}
      aria-label={`${MONTH_NAMES[month]} ${year}`}
    >
      <h2>{MONTH_NAMES[month]}</h2>
      <div className={styles.week} aria-hidden="true">
        {WEEKDAYS.map((_, i) => (
          <span key={i}>{WEEKDAYS[(i + FIRST_WEEKDAY) % 7]}</span>
        ))}
      </div>
      <ol className={styles.days}>
        {Array.from({ length }, (_, i) => {
          const no = numberOf(iso + String(i + 1).padStart(2, '0'))
          const place = i === 0 ? { gridColumnStart: offset + 1 } : undefined
          if (no === null || no >= pack.count) {
            return (
              <li key={iso + i} style={place}>
                <span className={`${styles.day} ${styles.closed}`}>{i + 1}</span>
              </li>
            )
          }
          const { look, text } = dayState(games, pack, no)
          const shown = only === null || look === only ? look : 'aside'
          return (
            <li key={iso + i} style={place}>
              <Link
                className={`${styles.day} ${styles[shown] ?? ''}`}
                to={at(WORDS, `/play/past/${no}`)}
                // The game hands it back, so that the filter is still on afterwards.
                state={{ show: only }}
                data-no={no}
                tabIndex={no === tabStop ? 0 : -1}
                title={`#${no}, ${text}`}
                aria-label={`${SPOKEN_DATE.format(new Date(dayOf(no)))}, number ${no}, ${text}`}
              >
                {i + 1}
              </Link>
            </li>
          )
        })}
      </ol>
    </section>
  )
})

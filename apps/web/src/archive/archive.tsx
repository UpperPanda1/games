import { dayOf, numberOf } from '@games/core'
import { type KeyboardEvent, type ReactNode, useRef } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { Problem } from '../app/problem.tsx'
import { type Games, nextUnplayed, useGames } from '../lib/games.ts'
import { cannotPlay, usePack } from '../lib/queries.ts'
import { SITE_NAME } from '../site.ts'
import controls from '../ui/controls.module.css'
import styles from './archive.module.css'
import { Jump } from './jump.tsx'
import { MONTH_NAMES, Month } from './month.tsx'

const FIRST_YEAR = 2021
const FIRST_MONTH = '2021-06'
const STEPS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }

const monthOf = (no: number) => dayOf(no).slice(0, 7)

function addMonths(month: string, change: number): string {
  const [year, index] = [Number(month.slice(0, 4)), Number(month.slice(5)) - 1]
  return new Date(Date.UTC(year, index + change)).toISOString().slice(0, 7)
}

export function Archive() {
  const pack = usePack()
  const games = useGames()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const grid = useRef<HTMLDivElement>(null)

  if (cannotPlay(pack)) {
    return (
      <Problem title="The puzzles did not load" retry={() => pack.refetch()}>
        {pack.error?.message}.
      </Problem>
    )
  }
  if (!pack.data) return <main className={styles.page} aria-busy="true" />

  const { count } = pack.data
  if (count === 0) return <Problem title="There are no puzzles yet" retry={() => pack.refetch()} />
  const lastMonth = monthOf(count - 1)
  const wanted = params.get('m') ?? ''
  const month =
    /^\d{4}-(0[1-9]|1[0-2])$/.test(wanted) && wanted >= FIRST_MONTH && wanted <= lastMonth
      ? wanted
      : lastMonth
  const year = Number(month.slice(0, 4))
  const lastYear = Number(lastMonth.slice(0, 4))

  // The month is in the address, so it survives opening a game and coming back.
  const inYear = (y: number) => {
    const same = `${y}${month.slice(4)}`
    return `?m=${same < FIRST_MONTH ? FIRST_MONTH : same > lastMonth ? lastMonth : same}`
  }

  const focusDay = (no: number) => {
    grid.current?.querySelector<HTMLElement>(`[data-no="${no}"]`)?.focus()
  }
  const move = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    const from = Number(event.target instanceof HTMLElement && event.target.dataset.no)
    if (!(event.target instanceof HTMLElement) || event.target.dataset.no === undefined) return
    const to = target(from, event.key, count)
    if (to === null) return
    event.preventDefault()
    if (monthOf(to) === month) return focusDay(to)
    // The new month has to be on the page before one of its days can take the focus.
    navigate(`?m=${monthOf(to)}`, { replace: true, preventScrollReset: true, flushSync: true })
    focusDay(to)
  }

  const firstOfMonth = numberOf(`${month}-01`) ?? 0

  return (
    <main className={styles.page}>
      <title>{SITE_NAME}</title>
      <div className={styles.head}>
        <div>
          <h1>Archive</h1>
          <p className={styles.lead}>
            Every daily puzzle since June 2021. {progress(games, count)}
          </p>
        </div>
        <Actions games={games} count={count} />
      </div>
      <div className={styles.tools}>
        <nav className={styles.years} aria-label="Year">
          {Array.from({ length: lastYear - FIRST_YEAR + 1 }, (_, i) => FIRST_YEAR + i).map((y) => (
            <Link
              key={y}
              className={styles.year}
              to={inYear(y)}
              replace
              preventScrollReset
              aria-current={y === year ? 'true' : undefined}
            >
              {y}
            </Link>
          ))}
        </nav>
        <Jump count={count} />
      </div>
      <div className={styles.stepper}>
        <Step to={addMonths(month, -1)} shown={month > FIRST_MONTH} label="Month before">
          <path d="M15 5l-7 7 7 7" />
        </Step>
        <select
          aria-label="Month"
          value={month}
          onChange={(event) => navigate(`?m=${event.target.value}`, { replace: true })}
        >
          {MONTH_NAMES.map((name, i) => {
            const value = `${year}-${String(i + 1).padStart(2, '0')}`
            if (value < FIRST_MONTH || value > lastMonth) return null
            return (
              <option key={name} value={value}>
                {name} {year}
              </option>
            )
          })}
        </select>
        <Step to={addMonths(month, 1)} shown={month < lastMonth} label="Month after">
          <path d="M9 5l7 7-7 7" />
        </Step>
      </div>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: the links inside take the keys */}
      <div className={styles.months} ref={grid} onKeyDown={move}>
        {MONTH_NAMES.map((name, i) => (
          <Month
            key={name}
            year={year}
            month={i}
            current={i === Number(month.slice(5)) - 1}
            pack={pack.data}
            games={games}
            tabStop={firstOfMonth}
          />
        ))}
      </div>
      <ul className={styles.key} aria-label="What the days look like">
        {(['won', 'lost', 'started', 'open'] as const).map((look) => (
          <li key={look}>
            <span className={`${styles.day} ${styles[look] ?? ''}`} />
            {
              { won: 'Solved', lost: 'Not solved', started: 'In progress', open: 'Not played' }[
                look
              ]
            }
          </li>
        ))}
      </ul>
    </main>
  )
}

/** Where a key leads from a day, or null if the key does nothing. Never leaves the archive. */
function target(from: number, key: string, count: number): number | null {
  const inside = (no: number) => Math.min(Math.max(no, 0), count - 1)
  const step = STEPS[key]
  if (step !== undefined) return inside(from + step)
  if (key !== 'PageUp' && key !== 'PageDown') return null
  const day = dayOf(from)
  const next = addMonths(day.slice(0, 7), key === 'PageUp' ? -1 : 1)
  // The 31st becomes the last day of a shorter month.
  for (let date = Number(day.slice(8)); date > 0; date--) {
    const no = numberOf(`${next}-${String(date).padStart(2, '0')}`)
    if (no !== null) return inside(no)
  }
  return inside(key === 'PageUp' ? 0 : count - 1)
}

function progress(games: Games, count: number): string {
  let finished = 0
  for (const game of games.values()) if (game.finishedAt !== null) finished++
  const total = count.toLocaleString('en')
  if (finished === 0) return `${total} to play, no account needed.`
  return `${finished.toLocaleString('en')} of ${total} finished.`
}

/** The one thing to do next: go on with a game, or open the next unplayed puzzle. */
function Actions({ games, count }: { games: Games; count: number }) {
  const navigate = useNavigate()
  const started = [...games].filter(([, game]) => game.finishedAt === null).at(-1)?.[0]
  const latest = [...games]
    .filter(([, game]) => game.finishedAt !== null)
    .sort(([, a], [, b]) => (b.finishedAt ?? 0) - (a.finishedAt ?? 0))[0]
  const next = started ?? nextUnplayed(games, count, latest?.[0] ?? null)
  if (next === null) return null

  const random = () => {
    const from = Math.floor(Math.random() * count)
    navigate(`/play/past/${nextUnplayed(games, count, from) ?? from}`)
  }
  return (
    <div className={styles.actions}>
      <button type="button" className={controls.button} onClick={random}>
        Random
      </button>
      <Link className={controls.primary} to={`/play/past/${next}`}>
        {started === undefined ? `Play #${next}` : `Continue #${next}`}
      </Link>
    </div>
  )
}

function Step(props: { to: string; shown: boolean; label: string; children: ReactNode }) {
  if (!props.shown) return <span />
  return (
    <Link to={`?m=${props.to}`} replace preventScrollReset aria-label={props.label}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        {props.children}
      </svg>
    </Link>
  )
}

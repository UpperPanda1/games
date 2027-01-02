import { dayOf, type FinishedGame, numberOf } from '@games/core'
import { type KeyboardEvent, type ReactNode, useMemo, useRef } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { GameLink } from '../app/game-link.tsx'
import { at, WORDS } from '../app/games.ts'
import { PackProblem } from '../app/problem.tsx'
import { finishedGames, nextUnplayed, randomPuzzle } from '../lib/finished-games.ts'
import { type Games, useGames } from '../lib/games.ts'
import { usePack } from '../lib/queries.ts'
import { SITE_NAME } from '../site.ts'
import controls from '../ui/controls.module.css'
import styles from './archive.module.css'
import { Jump } from './jump.tsx'
import { type DayState, MONTH_NAMES, Month } from './month.tsx'

const FIRST_YEAR = 2021
const FIRST_MONTH = '2021-06'
const STEPS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }

/** What the days look like. Each one also filters the calendar. */
const LOOKS: readonly { look: DayState['look']; name: string }[] = [
  { look: 'won', name: 'Solved' },
  { look: 'lost', name: 'Not solved' },
  { look: 'started', name: 'In progress' },
  { look: 'open', name: 'Not played' },
]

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
  const finished = useMemo(
    () => (pack.data ? finishedGames(games, pack.data) : []),
    [games, pack.data],
  )

  if (pack.problem) {
    return <PackProblem pack={pack} />
  }
  if (!pack.data) return <main className={styles.page} aria-busy="true" />

  const { data } = pack
  const { count } = data
  const lastMonth = monthOf(count - 1)
  const wanted = params.get('m') ?? ''
  const month =
    /^\d{4}-(0[1-9]|1[0-2])$/.test(wanted) && wanted >= FIRST_MONTH && wanted <= lastMonth
      ? wanted
      : lastMonth
  const year = Number(month.slice(0, 4))
  const lastYear = Number(lastMonth.slice(0, 4))

  const only = LOOKS.find(({ look }) => look === params.get('show'))?.look ?? null

  // Month and filter are in the address, so they survive opening a game and coming back.
  const address = (m: string, show = only) =>
    at(WORDS, `/archive?m=${m}${show ? `&show=${show}` : ''}`)
  const inYear = (y: number) => {
    const same = `${y}${month.slice(4)}`
    return address(same < FIRST_MONTH ? FIRST_MONTH : same > lastMonth ? lastMonth : same)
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
    navigate(address(monthOf(to)), { replace: true, preventScrollReset: true, flushSync: true })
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
            <span>Every daily puzzle since June 2021.</span> {progress(finished.length, count)}
          </p>
        </div>
        <Actions games={games} finished={finished} count={count} />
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
        <Step to={address(addMonths(month, -1))} shown={month > FIRST_MONTH} label="Month before">
          <path d="M15 5l-7 7 7 7" />
        </Step>
        <select
          aria-label="Month"
          value={month}
          onChange={(event) => navigate(address(event.target.value), { replace: true })}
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
        <Step to={address(addMonths(month, 1))} shown={month < lastMonth} label="Month after">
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
            pack={data}
            games={games}
            tabStop={firstOfMonth}
            only={only}
          />
        ))}
      </div>
      <div className={styles.key}>
        <span>Show only</span>
        {LOOKS.map(({ look, name }) => (
          <button
            key={look}
            type="button"
            aria-pressed={only === look}
            onClick={() =>
              navigate(address(month, only === look ? null : look), {
                replace: true,
                preventScrollReset: true,
              })
            }
          >
            <span className={`${styles.day} ${styles[look] ?? ''}`} aria-hidden="true" />
            {name}
          </button>
        ))}
      </div>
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

function progress(finished: number, count: number): string {
  const total = count.toLocaleString('en')
  if (finished === 0) return `${total} to play, no account needed.`
  return `${finished.toLocaleString('en')} of ${total} finished.`
}

/** The one thing to do next: go on with a game, or open the next unplayed puzzle. */
function Actions(props: { games: Games; finished: readonly FinishedGame[]; count: number }) {
  const { games, finished, count } = props
  const navigate = useNavigate()
  const over = new Set(finished.map(({ no }) => no))
  const started = [...games.keys()].filter((no) => no < count && !over.has(no)).at(-1)
  const next = started ?? nextUnplayed(finished, count, finished[0]?.no ?? null)
  if (next === null) return null

  const random = () => navigate(at(WORDS, `/play/past/${randomPuzzle(finished, count)}`))
  return (
    <div className={styles.actions}>
      <button type="button" className={controls.button} onClick={random}>
        Random
      </button>
      <GameLink className={controls.primary} to={`/play/past/${next}`}>
        {started === undefined ? `Play #${next}` : `Continue #${next}`}
      </GameLink>
    </div>
  )
}

function Step(props: { to: string; shown: boolean; label: string; children: ReactNode }) {
  if (!props.shown) return <span />
  return (
    <Link to={props.to} replace preventScrollReset aria-label={props.label}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        {props.children}
      </svg>
    </Link>
  )
}

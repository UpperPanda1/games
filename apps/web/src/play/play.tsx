import {
  answerAt,
  begunCount,
  checkGuess,
  dayOf,
  keyMarks,
  mark,
  OLDER_ANSWERS,
  type Pack,
  statusOf,
  type WordList,
  wordsLeft,
} from '@games/core'
import { useQueryClient } from '@tanstack/react-query'
import { type ReactNode, useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'
import { GameLink } from '../app/game-link.tsx'
import { at, WORDS } from '../app/games.ts'
import { Menu } from '../app/menu.tsx'
import { PackProblem, Problem } from '../app/problem.tsx'
import { useAccount } from '../lib/account.ts'
import { longDate } from '../lib/dates.ts'
import { finishedGames, nextUnplayed, randomPuzzle } from '../lib/finished-games.ts'
import { saveGame, useGames } from '../lib/games.ts'
import { problemText } from '../lib/problem-text.ts'
import { refreshPack, usePack, useWords } from '../lib/queries.ts'
import { changeSettings, useSettings } from '../lib/settings.ts'
import { updates, useUpdateReady } from '../lib/updates.ts'
import { Arrow } from '../ui/arrow.tsx'
import { Board, spokenGuess } from '../ui/board.tsx'
import controls from '../ui/controls.module.css'
import { Keyboard, keepFocus } from '../ui/keyboard.tsx'
import { useGuessEntry } from '../ui/use-guess-entry.ts'
import { Zoom } from '../ui/zoom.tsx'
import { FriendsResults } from './friends-results.tsx'
import styles from './play.module.css'
import { shareText } from './share-text.ts'

export function Play() {
  const text = useParams().no ?? ''
  const pack = usePack()
  const words = useWords()
  const no = /^\d{1,5}$/.test(text) ? Number(text) : -1
  // Someone sent a link to a day that came after the copy on this device.
  const unknown = pack.data && no >= pack.data.count && no < begunCount(Date.now())
  const [asked, setAsked] = useState(false)
  const client = useQueryClient()
  useEffect(() => {
    if (unknown && !asked) refreshPack(client).then(() => setAsked(true))
  }, [unknown, asked, client])

  if (pack.problem) return <PackProblem pack={pack} />
  if (words.isError) {
    // Asking again for the same file fails again if a newer version has replaced it.
    return (
      <Problem title="The word list did not load" retry={() => window.location.reload()}>
        Check your connection.
      </Problem>
    )
  }
  if (!pack.data || (unknown && !asked)) return <main className={styles.page} aria-busy="true" />

  const answer = answerAt(pack.data, no)
  if (answer === null) {
    return (
      <Problem title="There is no puzzle here">
        The archive goes from #0 to #{pack.data.count - 1}. A new one comes every day.
      </Problem>
    )
  }
  // The key gives every puzzle its own typed letters and messages.
  return <Puzzle key={no} no={no} answer={answer} pack={pack.data} words={words.data} />
}

interface Props {
  no: number
  answer: string
  pack: Pack
  words: WordList | undefined
}

const NO_GUESSES: readonly string[] = []

function Puzzle({ no, answer, pack, words }: Props) {
  const games = useGames()
  const settings = useSettings()
  const navigate = useNavigate()
  const [unsaved, setUnsaved] = useState(false)

  const { state } = useLocation()
  const filter = state?.show ? `&show=${state.show}` : ''

  const saved = games.get(no)
  const guesses = saved?.guesses ?? NO_GUESSES
  const hard = saved?.hard ?? settings.hard === 'on'
  const status = statusOf(guesses, answer)
  const marks = guesses.map((guess) => mark(guess, answer))
  /** The board as this screen last knew it. Anything else came from outside. */
  const [mine, setMine] = useState(guesses.join())
  const elsewhere = guesses.join() !== mine

  const submit = (word: string) => {
    if (!words) return 'The word list is still loading'
    const problem = checkGuess(word, { answer, guesses, hard }, words)
    if (problem) return problemText(problem)
    const next = [...guesses, word]
    const over = statusOf(next, answer) !== 'playing'
    setMine(next.join())
    const imported = saved?.imported && { imported: true as const }
    const finishedAt = over ? Date.now() : null
    setUnsaved(!saveGame(no, { guesses: next, hard, finishedAt, ...imported }))
    return null
  }

  // Only after a word was corrected: the last guess of an open game is now the answer. A game
  // that the server has judged stays as it is, or two tabs would change and send it without end.
  useEffect(() => {
    if (saved && !saved.sent && saved.finishedAt === null && status !== 'playing') {
      saveGame(no, { ...saved, finishedAt: Date.now() })
    }
  }, [no, saved, status])

  const random = () => {
    const to = randomPuzzle(finishedGames(games, pack), pack.count, no)
    navigate(at(WORDS, `/play/past/${to}`), { state })
  }

  const entry = useGuessEntry({ count: guesses.length, open: status === 'playing', submit })
  const settled = entry.shown === guesses.length
  const finished = status !== 'playing' && settled
  const last = guesses[entry.shown - 1]
  const lastMarks = marks[entry.shown - 1]

  return (
    <main className={`${styles.page} ${controls.fit}`}>
      <title>{`#${no}, ${longDate(dayOf(no))}`}</title>
      <div className={styles.top}>
        <div className={styles.ways}>
          <Menu />
          <GameLink className={controls.back} to={`/archive?m=${dayOf(no).slice(0, 7)}${filter}`}>
            <Arrow to="left" />
            Archive
          </GameLink>
        </div>
        <div className={styles.title}>
          <h1>#{no}</h1>
          <p>{longDate(dayOf(no))}</p>
        </div>
        <div className={styles.side}>
          <Zoom />
          <button
            type="button"
            className={styles.hard}
            aria-pressed={hard}
            disabled={guesses.length > 0}
            // Keeps the focus off the button, or the next Enter would switch it back.
            onPointerDown={(event) => event.preventDefault()}
            title={guesses.length > 0 ? 'This can only change before the first guess' : undefined}
            onClick={() => changeSettings({ hard: hard ? 'off' : 'on' })}
          >
            Hard mode {hard ? 'on' : 'off'}
          </button>
        </div>
      </div>
      <nav className={styles.steps} aria-label="Other puzzles">
        <Step no={no - 1} last={pack.count - 1} state={state}>
          <Arrow to="left" />
          Previous
        </Step>
        <button
          type="button"
          className={controls.button}
          onPointerDown={keepFocus}
          onClick={random}
        >
          Random
        </button>
        <Step no={no + 1} last={pack.count - 1} state={state}>
          Next
          <Arrow to="right" />
        </Step>
      </nav>
      <div className={controls.game}>
        <Board
          guesses={guesses}
          marks={marks}
          typed={entry.typed}
          revealing={entry.revealing}
          refusals={entry.refusals}
        />
        <p className={controls.message} role="status">
          {entry.notice ||
            (elsewhere && 'Continued on another device or tab') ||
            (unsaved && 'This browser is not saving your games')}
        </p>
        <p className="sr-only" aria-live="polite">
          {last && lastMarks && `Guess ${entry.shown}: ${spokenGuess(last, lastMarks)}.`}
          {finished && ` ${resultText(guesses, answer)}`}
        </p>
      </div>
      {finished ? (
        <Result
          state={state}
          no={no}
          answer={answer}
          guesses={guesses}
          hard={hard}
          words={words}
          next={nextUnplayed(finishedGames(games, pack), pack.count, no)}
          finishedCount={finishedGames(games, pack).length}
        />
      ) : (
        <Keyboard marks={keyMarks(guesses, marks.slice(0, entry.shown))} onKey={entry.press} />
      )}
    </main>
  )
}

interface StepProps {
  /** Where it leads. Outside the archive, the button stays in its place but is off. */
  no: number
  last: number
  /** The filter of the calendar, for the way back. */
  state: unknown
  children: ReactNode
}

function Step({ no, last, state, children }: StepProps) {
  if (no < 0 || no > last) {
    return (
      <button type="button" className={controls.button} disabled>
        {children}
      </button>
    )
  }
  return (
    <GameLink
      className={controls.button}
      to={`/play/past/${no}`}
      state={state}
      onPointerDown={keepFocus}
    >
      {children}
      <span className="sr-only"> puzzle, #{no}</span>
    </GameLink>
  )
}

function resultText(guesses: readonly string[], answer: string): string {
  return statusOf(guesses, answer) === 'won'
    ? `Solved in ${guesses.length}`
    : `The word was ${answer.toUpperCase()}`
}

interface ResultProps {
  finishedCount: number
  /** The filter of the calendar, for the way back. */
  state: unknown
  no: number
  answer: string
  guesses: readonly string[]
  hard: boolean
  words: WordList | undefined
  next: number | null
}

function Result({ state, finishedCount, no, answer, guesses, hard, words, next }: ResultProps) {
  const [shared, setShared] = useState('')
  const left = useMemo(() => words && wordsLeft(guesses, answer, words), [guesses, answer, words])
  const older = OLDER_ANSWERS.get(no)
  const account = useAccount()
  const { palette } = useSettings()
  // The bar that says so is hidden during a game, and many people see no other page.
  const updateReady = useUpdateReady()

  const share = async () => {
    const link = `${window.location.origin}${at(WORDS, `/play/past/${no}`)}`
    const text = shareText({ no, guesses, answer, hard, link, palette })
    try {
      await navigator.clipboard.writeText(text)
      setShared('Copied')
    } catch {
      setShared('This browser does not allow copying')
    }
  }

  return (
    <section className={styles.result} aria-label="Result">
      <h2>{resultText(guesses, answer)}</h2>
      <div className={styles.buttons}>
        <button type="button" className={controls.button} onClick={share}>
          Copy result
        </button>
        {next !== null && (
          <GameLink className={controls.primary} to={`/play/past/${next}`} state={state}>
            Next: #{next}
          </GameLink>
        )}
      </div>
      <p className={`${controls.message} ${styles.copied}`} role="status">
        {shared}
      </p>
      {/* Without commas inside the numbers, which would look like the ones between them. */}
      {left && <p className={styles.quiet}>Words left after each guess: {left.join(', ')}</p>}
      {older && (
        <p className={styles.quiet}>Some players had to find {older.toUpperCase()} that day.</p>
      )}
      <div className={styles.links}>
        <FriendsResults no={no} answer={answer} />
        {!account && finishedCount >= 3 && (
          <GameLink to="/account">Sign in to sync your games</GameLink>
        )}
        <GameLink to={`/about?from=/play/past/${no}#report`}>Report a problem</GameLink>
        {updateReady && (
          <button type="button" onClick={() => updates.apply()}>
            Load the new version
          </button>
        )}
      </div>
    </section>
  )
}

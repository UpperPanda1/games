import { useMutation } from '@tanstack/react-query'
import { type FormEvent, useEffect, useRef, useState } from 'react'
import { useLocation, useSearchParams } from 'react-router'
import { GameLink } from '../app/game-link.tsx'
import { GAME_2048, useGame } from '../app/games.ts'
import { useMe } from '../lib/me.ts'
import { request } from '../lib/queries.ts'
import { useSettings } from '../lib/settings.ts'
import { SITE_NAME } from '../site.ts'
import controls from '../ui/controls.module.css'
import { HumanCheck } from '../ui/human-check.tsx'
import { PALETTES } from '../ui/palettes.ts'
import styles from './about.module.css'

export function About() {
  const in2048 = useGame().game === GAME_2048
  return (
    <main className={styles.page}>
      <title>About</title>
      {in2048 ? <About2048 /> : <AboutWords />}
      <section>
        <h2>Your data</h2>
        <p>
          Your games stay in this browser unless you sign in. There are no ads or trackers. A
          message you send below is kept until it has been read and removed.{' '}
          <GameLink to="/privacy">More on privacy</GameLink>
        </p>
      </section>
      <Report />
      <section>
        <h2>Credits</h2>
        <ul>
          <li>
            2048: the game by <a href="https://github.com/gabrielecirulli/2048">Gabriele Cirulli</a>
            , 2014, under the MIT license. The rules are his, the code here is not
          </li>
          <li>
            Words: <a href="http://wordlist.aspell.net/">SCOWL</a>, copyright 2000-2016 by Kevin
            Atkinson, and the public domain ENABLE list
          </li>
          <li>
            Easy, normal and harder levels:{' '}
            <a href="https://github.com/rspeer/wordfreq">wordfreq</a> by Robyn Speer. Those three
            lists are shared under{' '}
            <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>
          </li>
          <li>
            Letters: <a href="https://www.brailleinstitute.org/freefont/">Atkinson Hyperlegible</a>{' '}
            by the Braille Institute
          </li>
        </ul>
      </section>
    </main>
  )
}

function AboutWords() {
  const { right, near } = PALETTES[useSettings().palette]
  return (
    <>
      <section>
        <h1>About {SITE_NAME}</h1>
        <p>
          Every daily five-letter word puzzle since June 19, 2021, to play in any order, alone or in
          a live room with friends. A new one comes every day. Beside it stands 2048, with the same
          account and the same friends.
        </p>
        <p>
          This is an independent, unofficial site. It is not linked to The New York Times, which
          owns the Wordle name and runs the daily puzzle.
        </p>
      </section>
      <section>
        <h2>How it works</h2>
        <p>
          Find the word in six guesses. After each guess, {right.name} tile means the letter is in
          the right place, {near.name} one means it belongs somewhere else, and a gray one means it
          is not in the word.
        </p>
        <p>
          Hard mode makes you use every hint you have been shown. Averages count a missed word as
          seven guesses.
        </p>
      </section>
    </>
  )
}

function About2048() {
  return (
    <>
      <section>
        <h1>About 2048</h1>
        <p>
          Slide the tiles and join equal ones until you reach 2048, and go on from there. Your
          scores stand next to those of your friends, the same friends as in {SITE_NAME}.
        </p>
      </section>
      <section>
        <h2>How it works</h2>
        <p>
          Every move slides all tiles as far as they go. Two equal tiles that meet become one with
          their sum, and that sum is added to your score. Then a new tile comes up, a 2 or, one time
          in ten, a 4. The game ends when nothing can move.
        </p>
        <p>
          Use the arrow keys, W A S D, or swipe. Buttons for the four directions can be switched on
          in the <GameLink to="/settings">settings</GameLink>.
        </p>
        <p>
          A game that you put away for a new one counts if it reached a tile of 128. With an
          account, the server plays your moves again and works out the score itself.
        </p>
        <p>
          In a <GameLink to="/rooms">room</GameLink> up to eight people play against each other, and
          others can watch. Games without a clock wait for 7 days, so that you can come back to
          them.
        </p>
      </section>
    </>
  )
}

function Report() {
  const [params] = useSearchParams()
  const { at } = useGame()
  const puzzle = /^\/play\/past\/(\d{1,5})$/.exec(params.get('from') ?? '')?.[1]
  const [text, setText] = useState('')
  const [token, setToken] = useState<string | null>(null)
  const [tries, setTries] = useState(0)
  const human = useMe().data?.human ?? null
  const { hash } = useLocation()
  const box = useRef<HTMLTextAreaElement>(null)

  // The router keeps the scroll position but does not follow #report by itself.
  useEffect(() => {
    if (hash === '#report') box.current?.focus()
  }, [hash])

  const send = useMutation({
    mutationFn: () =>
      request('/api/reports', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          page: puzzle ? at(`/play/past/${puzzle}`) : at('/about'),
          text,
          ...(token && { human: token }),
        }),
      }),
    onSuccess: () => setText(''),
    onSettled: () => {
      setToken(null)
      setTries((n) => n + 1)
    },
  })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!send.isPending) send.mutate()
  }

  return (
    <section id="report">
      <h2>Contact</h2>
      <form className={styles.form} onSubmit={submit}>
        <label htmlFor="message">
          {puzzle
            ? `What is wrong with #${puzzle}?`
            : 'Report a problem, or ask for something to be removed.'}{' '}
          Add an address if you would like an answer.
        </label>
        <textarea
          id="message"
          ref={box}
          required
          maxLength={1000}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        {human && <HumanCheck key={tries} siteKey={human} onToken={setToken} />}
        <button
          type="submit"
          className={controls.button}
          disabled={send.isPending || (human !== null && token === null)}
        >
          Send
        </button>
        <p role="status">{send.isSuccess && 'Sent. Thank you'}</p>
        {send.error && (
          <p className={styles.error} role="alert">
            {send.error.message}
          </p>
        )}
      </form>
    </section>
  )
}

import { useMutation } from '@tanstack/react-query'
import { type FormEvent, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router'
import { useMe } from '../lib/me.ts'
import { request } from '../lib/queries.ts'
import { useSettings } from '../lib/settings.ts'
import { SITE_NAME } from '../site.ts'
import controls from '../ui/controls.module.css'
import { HumanCheck } from '../ui/human-check.tsx'
import { PALETTES } from '../ui/palettes.ts'
import styles from './about.module.css'

export function About() {
  const { right, near } = PALETTES[useSettings().palette]
  return (
    <main className={styles.page}>
      <title>About</title>
      <section>
        <h1>About {SITE_NAME}</h1>
        <p>
          Every daily five-letter word puzzle since June 19, 2021, to play in any order, alone or in
          a live room with friends. A new day opens once that date has ended everywhere on Earth.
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
      <section>
        <h2>Your data</h2>
        <p>
          Your games stay in this browser unless you sign in. There are no ads or trackers. A
          message you send below is kept until it has been read and removed.{' '}
          <Link to="/privacy">More on privacy</Link>
        </p>
      </section>
      <Report />
      <section>
        <h2>Credits</h2>
        <ul>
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

function Report() {
  const [params] = useSearchParams()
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
          page: puzzle ? `/play/past/${puzzle}` : '/about',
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
